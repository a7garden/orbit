import { readdirSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { once, EventEmitter } from 'node:events'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LocalPi } from '../server/local-pi.ts'
import { makePreview, previewReply } from '../server/preview.ts'
import { Workspace } from '../workspace.ts'
import { Engine } from '../server/engine.ts'

test(
  'Pi SDK on loopback: manual and approved scheduled work share a session, including after restart',
  { timeout: 90000 },
  async () => {
    const lengths: number[] = []
    const preview = await makePreview((count) => lengths.push(count))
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
  'SDK catalog, progress, tool restriction, lost history and cancellation',
  { timeout: 30000 },
  async (t) => {
    const tools: number[] = []
    const preview = await makePreview((_, count) => tools.push(count))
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
    const dir = join(preview.dir, 'sessions', id.slice(3))
    const history = readdirSync(dir).find((name) => name.endsWith('.jsonl'))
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
