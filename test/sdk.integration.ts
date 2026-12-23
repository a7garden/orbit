import { mkdirSync, readFileSync, writeFileSync, readdirSync, unlinkSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { once, EventEmitter } from 'node:events'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LocalPi } from '../server/local-pi.ts'
import { makePreview, previewReply } from '../server/preview.ts'
import { Workspace } from '../workspace.ts'
import { Engine } from '../server/engine.ts'

test(
  'Durable on loopback: manual and approved scheduled work share a session, including after restart',
  { timeout: 90000 },
  async () => {
    const lengths: number[] = []
    const preview = await makePreview((count) => {
      lengths.push(count)
    })
    const path = join(preview.dir, 'orbit.sqlite')
    const dir = join(preview.dir, 'sessions')
    const switches = new EventEmitter()
    const connect = async () => {
      const running = new LocalPi(dir, { preview: preview.env })
      const db = new Workspace(path)
      const engine = new Engine(
        db,
        join(preview.dir, 'staff'),
        running,
        () => {
          const run = db.view('preview').runs.at(-1)
          if (run && run.finished !== null) switches.emit('finished', run)
        },
        true,
      )
      engine.start()
      return {
        db,
        engine,
        close: async () => {
          await engine.close()
          db.close()
          await running.close()
        },
      }
    }
    let app: Awaited<ReturnType<typeof connect>> | undefined
    try {
      app = await connect()
      preview.seed(app.db)
      const pending = app.engine.view().runs[0]
      const whenDone = () => once(switches, 'finished', { signal: AbortSignal.timeout(25000) })
      const first = whenDone()
      await app.engine.execute({
        type: 'run.review',
        decision: 'approve',
        id: pending.id,
        revision: pending.revision,
      })
      const [report] = await first
      assert.equal(report.result, previewReply)
      const session = app.db.target(report.thread).session
      assert(session)
      await app.close()
      app = undefined
      app = await connect()
      assert.equal(app.db.target(report.thread).session, session)
      const second = whenDone()
      const id = await app.engine.execute({
        type: 'message.send',
        thread: report.thread,
        prompt: 'continue',
        request: crypto.randomUUID(),
      })
      const [answer] = await second
      assert.equal(answer.id, id)
      assert.equal(answer.result, previewReply)
      assert.equal(app.db.target(report.thread).session, session)
      assert.equal(app.engine.view().runs.length, 2)
      assert.equal(lengths.length, 2)
      assert.ok(lengths[1] >= lengths[0] + 2, 'SDK restored the earlier user and assistant messages')
    } finally {
      await app?.close()
      preview.close()
    }
  },
)

test(
  'SDK catalog, Durable progress, tool restriction, lost history and cancellation',
  { timeout: 30000 },
  async (t) => {
    const tools: number[] = []
    const preview = await makePreview((_, count) => {
      tools.push(count)
    })
    const runtime = new LocalPi(join(preview.dir, 'sessions'), { preview: preview.env })
    t.after(async () => {
      await runtime.close()
      preview.close()
    })
    const catalog = await runtime.catalog()
    assert.ok(catalog.models.some((m) => m.key === 'offline/orbit-model'))
    assert.ok(!JSON.stringify(catalog).includes('127.0.0.1'))
    const id = await runtime.open()
    async function submit(request: string) {
      await runtime.send(id, request, 'hello', preview.dir, undefined, true)
      const stream = runtime.progress(request)
      assert.ok(stream)
      return new Response(stream).text()
    }
    const output = await submit('turn')
    assert.ok(output.includes(previewReply))
    const result = await runtime.read(id)
    assert.equal(result.answers[0]?.text, previewReply)
    assert.equal(result.stats?.model, 'offline/orbit-model')
    assert.deepEqual(tools, [0])
    const dir = join(preview.dir, 'sessions', id.slice('pi:durable:'.length))
    const history = readdirSync(dir).find((name) => name.endsWith('.sqlite'))
    assert.ok(history)
    unlinkSync(join(dir, history))
    await submit('missing')
    assert.ok((await runtime.read(id)).failure)
    assert.deepEqual(tools, [0])
    await runtime.send(id, 'cancel', 'hello', preview.dir)
    assert.ok(await runtime.stop(id))
    assert.equal(await runtime.stop(id), false)
  },
)

test(
  'restore an interrupted Durable admission without resubmitting input or duplicating a completed run',
  { timeout: 30000 },
  async (t) => {
    const started = Promise.withResolvers<void>()
    const unblock = Promise.withResolvers<void>()
    const requests: number[] = []
    const preview = await makePreview(async (count) => {
      requests.push(count)
      if (requests.length === 1) {
        started.resolve()
        await unblock.promise
      }
    })
    const dir = join(preview.dir, 'sessions')
    const connect = () => new LocalPi(dir, { preview: preview.env })
    let runtime = connect()
    t.after(async () => {
      unblock.resolve()
      await runtime.close()
      preview.close()
    })
    const id = await runtime.open()
    await runtime.send(id, 'one', 'single input', preview.dir)
    await started.promise
    await runtime.close()
    unblock.resolve()
    async function recover(request: string) {
      runtime = connect()
      await runtime.send(id, request, '', preview.dir, undefined, false, 0, true)
      await new Response(runtime.progress(request)).text()
      const status = await runtime.read(id)
      await runtime.close()
      return status
    }
    assert.equal((await recover('one')).answers[0]?.text, previewReply)
    assert.equal((await recover('one')).answers[0]?.text, previewReply)
    assert.deepEqual((await recover('never-admitted')).answers, [])
    assert.deepEqual(requests, [requests[0], requests[0]])
  },
)

test(
  'normal mode runs Durable coding tools in the project; a discussion has none; SDK sessions still reopen',
  { timeout: 45000 },
  async (t) => {
    const preview = await makePreview()
    const folder = join(preview.dir, 'project')
    mkdirSync(folder)
    const sessionDir = join(preview.dir, 'sessions')
    const runtime = new LocalPi(sessionDir, { env: preview.env })
    const counts: number[] = []
    const history: number[] = []
    const server = createServer(async (req, res) => {
      let input = ''
      for await (const part of req) input += part
      const body = JSON.parse(input)
      counts.push(body.tools?.length ?? 0)
      history.push(body.messages.length)
      const write = counts.length === 1
      const delta = write
        ? {
            role: 'assistant',
            tool_calls: [
              {
                index: 0,
                id: 'write_1',
                type: 'function',
                function: {
                  name: 'write',
                  arguments: JSON.stringify({ path: 'proof.txt', content: 'from Durable' }),
                },
              },
            ],
          }
        : { role: 'assistant', content: 'finished' }
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      for (const chunk of [
        { delta, finish_reason: null },
        { delta: {}, finish_reason: write ? 'tool_calls' : 'stop' },
      ]) {
        res.write(
          'data: ' +
            JSON.stringify({
              id: 'local',
              object: 'chat.completion.chunk',
              model: 'orbit-model',
              created: 1,
              choices: [{ index: 0, ...chunk }],
            }) +
            '\n\n',
        )
      }
      res.end('data: [DONE]\n\n')
    })
    t.after(async () => {
      await runtime.close()
      server.closeAllConnections()
      server.close()
      preview.close()
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    const path = join(preview.dir, 'pi', 'models.json')
    const models = JSON.parse(readFileSync(path, 'utf8'))
    models.providers.offline.baseUrl = 'http://127.0.0.1:' + address.port + '/v1'
    writeFileSync(path, JSON.stringify(models))
    async function turn(id: string, discussion = false, tools?: import('../shared/model.ts').CodingTool[]) {
      const request = crypto.randomUUID()
      await runtime.send(id, request, 'hello', folder, 'offline/orbit-model', discussion, 0, false, tools)
      await new Response(runtime.progress(request)).text()
      assert.equal((await runtime.read(id)).answers[0]?.text, 'finished')
    }
    await turn(await runtime.open())
    assert.equal(readFileSync(join(folder, 'proof.txt'), 'utf8'), 'from Durable')
    await turn(await runtime.open(), true)
    assert.deepEqual(counts, [4, 4, 0])
    const old = crypto.randomUUID()
    mkdirSync(join(sessionDir, old))
    await turn('pi:' + old)
    await turn('pi:' + old)
    assert.ok(history[4] > history[3])
    const project = await runtime.open()
    await turn(project, false, ['read'])
    await turn(project, false, [])
    assert.deepEqual(counts.slice(-2), [1, 0])
  },
)
