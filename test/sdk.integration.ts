import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, unlinkSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { once, EventEmitter } from 'node:events'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { backupCommand } from '../server/snapshot-cli.ts'
import { digest } from '../server/plugin-sdk.ts'
import { pluginPackage } from '../plugins/records/contract.ts'
import { LocalPi } from '../server/local-pi.ts'
import { makePreview, previewReply } from '../server/preview.ts'
import { Workspace } from '../workspace.ts'
import { connectors, inspectConnector } from '../server/connections.ts'
import { Engine } from '../server/engine.ts'

test(
  'Durable and existing SDK sessions deliver image bytes to the loopback model',
  { timeout: 45000 },
  async (t) => {
    const received: unknown[] = []
    const effort: (string | undefined)[] = []
    const preview = await makePreview((_, __, last, thinking) => {
      received.push(last)
      effort.push(thinking)
    })
    const sessions = join(preview.dir, 'sessions')
    const runtime = new LocalPi(sessions, { preview: preview.env })
    t.after(async () => {
      await runtime.close()
      preview.close()
    })
    const png =
      'iVBORw0KGgoAAAANSUhEUgAAAGAAAABgAQAAAADK40qVAAAAHklEQVR4nGP8z4AATEhshlEOwyiHYZQzGgYQMDQ5ALNbAb8tf01jAAAAAElFTkSuQmCC'
    const old = crypto.randomUUID()
    mkdirSync(join(sessions, old), { recursive: true })
    for (const id of [await runtime.open(), 'pi:' + old]) {
      const request = crypto.randomUUID()
      await runtime.send(
        id,
        request,
        'before [이미지 #2] after',
        preview.dir,
        undefined,
        false,
        0,
        false,
        undefined,
        undefined,
        { images: [{ slot: 2, data: png }], thinking: 'high' },
      )
      await new Response(runtime.progress(request)).text()
      const response = await runtime.read(id)
      assert.equal(response.answers[0]?.text, previewReply, response.failure)
      assert.equal(effort.at(-1), 'high')
      const parts = received.at(-1)
      assert.ok(Array.isArray(parts))
      assert.deepEqual(
        parts.filter((part) => part.type === 'image_url').map((part) => part.image_url.url),
        ['data:image/png;base64,' + png],
      )
      if (id.startsWith('pi:durable:')) {
        assert.ok(parts[0].text.endsWith('before [이미지 #2]'))
        assert.equal(parts[1].type, 'image_url')
        assert.ok(parts[2].text.includes('after'))
      }
    }
    assert.equal(received.length, 2)
  },
)

test(
  'Durable on loopback: manual and approved scheduled work share a session, including after restart',
  { timeout: 90000 },
  async () => {
    const lengths: number[] = []
    const preview = await makePreview((count) => {
      lengths.push(count)
    })
    let root = join(preview.dir, 'live')
    mkdirSync(root, { mode: 0o700 })
    const switches = new EventEmitter()
    const connect = async () => {
      const running = new LocalPi(join(root, 'sessions'), { preview: preview.env })
      const db = new Workspace(join(root, 'orbit.sqlite'))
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
      const archive = join(preview.dir, 'backup')
      const checked = await backupCommand('create', archive, { data: root })
      assert.ok(checked.sessions >= 1)
      root = join(preview.dir, 'restored')
      await backupCommand('restore', archive, { data: root, approve: checked.digest })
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
  'Studio generates and validates a package on a tool-free, separate Durable session before any project work',
  { timeout: 60000 },
  async () => {
    const seen: number[] = []
    const preview = await makePreview((_, tools) => {
      seen.push(tools)
    })
    const db = new Workspace(join(preview.dir, 'studio.sqlite'))
    const runtime = new LocalPi(join(preview.dir, 'sessions'), { preview: preview.env })
    const switches = new EventEmitter()
    const engine = new Engine(
      db,
      join(preview.dir, 'new-staff'),
      runtime,
      () => {
        const row = db.view('preview').runs.at(-1)
        if (row?.finished) switches.emit('done', row)
      },
      true,
    )
    try {
      preview.seed(db)
      engine.start()
      const target = db.view('preview').threads.find((t) => t.project === 'Moonlight')!
      const generate = async (app?: string) => {
        const request = crypto.randomUUID()
        const signal = once(switches, 'done', { signal: AbortSignal.timeout(24000) })
        await engine.execute({
          type: 'studio.generate',
          project: 'Moonlight',
          thread: target.id,
          request,
          prompt: 'Generate the package',
          app,
        })
        const [row] = await signal
        assert.equal(row.phase, 'done', row.result)
        const task = db.run(request)
        assert.ok(db.session(task)?.startsWith('pi:durable:'))
        assert.equal(db.target(target.id).session, null)
        assert.equal(
          db.pageBridge(task, db.session(task)!, () => {}),
          undefined,
        )
        assert.notEqual(
          db.executionFolder(task, join(preview.dir, 'new-staff')),
          db.project('Moonlight').folder,
        )
        const proposal = db.drafts('Moonlight', request)[0]
        assert.ok('preview' in proposal && proposal.preview, JSON.stringify(proposal).slice(0, 400))
        return proposal.preview
      }
      const draft = await generate()
      assert.equal(draft.manifest.version, 1)
      assert.deepEqual(db.plugins('Moonlight'), [])
      db.execute({
        type: 'plugin.install',
        project: 'Moonlight',
        manifest: draft.manifest,
        approve: draft.digest,
        current: 0,
      })
      const next = await generate(draft.manifest.id)
      assert.equal(next.manifest.version, 2)
      assert.equal(db.plugins('Moonlight')[0].version, 1)
      const request = crypto.randomUUID()
      const complete = once(switches, 'done', { signal: AbortSignal.timeout(24000) })
      await engine.execute({
        type: 'studio.generate',
        screen: true,
        project: 'Moonlight',
        thread: target.id,
        request,
        prompt: 'Create an app',
      })
      await complete
      const app = db.library('Moonlight').drafts[0]
      assert.equal(app.name, '목표 기록 예시')
      assert.equal(app.icon, 'chart')
      assert.equal(
        db.library('Moonlight').releases.some((r) => r.id === app.id),
        false,
      )
      assert.equal(db.drafts('Moonlight').length, 2)
      assert.equal(app.methods?.[0].id, 'total')
      assert.deepEqual(app.origins, ['https://example.org'])
      const release = await engine.execute({
        type: 'studio.publish',
        project: 'Moonlight',
        draft: app.id,
        name: app.name,
        html: app.html,
        methods: app.methods,
        origins: app.origins,
      })
      const plan = crypto.randomUUID()
      const ready = once(switches, 'done', { signal: AbortSignal.timeout(24000) })
      await engine.execute({
        type: 'studio.generate',
        screen: true,
        adapt: true,
        project: 'Moonlight',
        thread: target.id,
        parent: release,
        request: plan,
        prompt: 'Configure this project',
      })
      await ready
      assert.equal(db.library('Moonlight').plans[0].id, plan)
      assert.equal(db.drafts('Moonlight').length, 2)
      const id = await engine.execute({ type: 'studio.install', project: 'Moonlight', plan })
      assert.deepEqual(db.library('Moonlight', id).setup?.settings, { unit: '건' })
      assert.deepEqual(db.library('Moonlight', id).network, [])
      assert.deepEqual(seen, [0, 0, 0, 0])
    } finally {
      await engine.close()
      db.close()
      await runtime.close()
      preview.close()
    }
  },
)

test(
  'verified generation catches a real button error and requests only one isolated repair',
  {
    timeout: 45000,
    skip: !['/Applications/Google Chrome.app', '/opt/google/chrome/chrome', '/usr/bin/google-chrome'].some(
      (file) => existsSync(file),
    ),
  },
  async () => {
    const seen: number[] = []
    const preview = await makePreview((_, tools) => {
      seen.push(tools)
    })
    const db = new Workspace(join(preview.dir, 'check.sqlite'))
    const runtime = new LocalPi(join(preview.dir, 'sessions'), { preview: preview.env })
    const events = new EventEmitter()
    const project = 'Moonlight'
    const engine = new Engine(
      db,
      join(preview.dir, 'staff'),
      runtime,
      () => {
        const checks = Object.values(db.library(project).checks)
        if (
          (checks.length === 2 && checks.every((c) => c.report)) ||
          checks.some((c) => c.report?.status === 'unavailable')
        )
          events.emit('checked')
      },
      true,
    )
    try {
      preview.seed(db)
      engine.start()
      const thread = db.view('preview').threads.find((t) => t.project === project)!.id
      const done = once(events, 'checked', { signal: AbortSignal.timeout(35000) })
      await engine.execute({
        type: 'studio.generate',
        thread,
        project,
        screen: true,
        verify: true,
        prompt: '[test:repair]',
        request: crypto.randomUUID(),
      })
      await done
      const { checks, drafts } = db.library(project)
      assert.equal(drafts.length, 2, JSON.stringify(checks))
      assert.match(checks[drafts[1].id].report!.errors.join(' '), /missingHandler/)
      assert.ok(checks[drafts[1].id].repair)
      const report = checks[drafts[0].id].report!
      assert.equal(report.status, 'partial', JSON.stringify(report.errors))
      assert.ok(report.limited)
      assert.equal(report.scenarios?.length, 3)
      assert.ok(report.reloaded)
      assert.deepEqual(
        report.screens?.map((s) => s.width),
        [900, 390],
      )
      assert.equal(checks[drafts[0].id].report!.controls, 3)
      assert.deepEqual(seen, [0, 0])
    } finally {
      await engine.close()
      db.close()
      await runtime.close()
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
    const initial = submit('turn')
    await assert.rejects(runtime.send(id, 'overlap', 'second', preview.dir, undefined, true), /active/)
    const output = await initial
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
  'Durable coding and page tools follow project grants; discussions have none; SDK sessions still reopen',
  { timeout: 45000 },
  async (t) => {
    const preview = await makePreview()
    const folder = join(preview.dir, 'project')
    mkdirSync(folder)
    const sessionDir = join(preview.dir, 'sessions')
    const runtime = new LocalPi(sessionDir, { env: preview.env })
    const counts: number[] = []
    const history: number[] = []
    const calls: { name: string; args: object }[] = []
    const exposed: string[][] = []
    const replies: string[] = []
    const mcpCalls: unknown[] = []
    const server = createServer(async (req, res) => {
      let input = ''
      for await (const part of req) input += part
      const body = JSON.parse(input)
      if (req.url === '/mcp') {
        if (!body.id) {
          res.writeHead(202)
          res.end()
          return
        }
        if (body.method === 'tools/call') mcpCalls.push(body.params)
        const result =
          body.id === 1
            ? { protocolVersion: '2025-06-18' }
            : body.id === 2
              ? {
                  tools: [
                    { name: 'lookup', annotations: { readOnlyHint: true } },
                    { name: 'write', annotations: { destructiveHint: true } },
                  ],
                }
              : { content: [{ type: 'text', text: 'MCP response verified' }] }
        res.setHeader('content-type', 'application/json')
        res.end(JSON.stringify({ jsonrpc: '2.0', id: body.id, result }))
        return
      }
      counts.push(body.tools?.length ?? 0)
      history.push(body.messages.length)
      exposed.push((body.tools ?? []).map((t: { function: { name: string } }) => t.function.name))
      if (body.messages.at(-1)?.role === 'tool') replies.push(JSON.stringify(body.messages.at(-1).content))
      const call = calls.shift()
      const write = counts.length === 1 || !!call
      const delta = write
        ? {
            role: 'assistant',
            tool_calls: [
              {
                index: 0,
                id: 'action_' + counts.length,
                type: 'function',
                function: {
                  name: call?.name ?? 'write',
                  arguments: JSON.stringify(call?.args ?? { path: 'proof.txt', content: 'from Durable' }),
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
      const feed = await new Response(runtime.progress(request)).text()
      assert.equal((await runtime.read(id)).answers[0]?.text, 'finished')
      return JSON.parse(feed.trim().split('\n').at(-1)!)
    }
    const progress = await turn(await runtime.open())
    assert.deepEqual(progress.calls, [{ sequence: 1, name: 'write', state: 'ended' }])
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
    const worker = runtime.idleWorker(project)
    assert.ok(worker)
    await turn(project, false, [])
    assert.equal(runtime.idleWorker(project), worker)
    assert.deepEqual(counts.slice(-2), [1, 0])
    const parallel = await runtime.open()
    await Promise.all([turn(project, false, []), turn(parallel, false, [])])
    assert.equal(runtime.idleWorker(project), worker)
    assert.ok(runtime.idleWorker(parallel))
    assert.notEqual(runtime.idleWorker(parallel), worker)

    // Exercise the real Engine → fork → Durable → IPC → SQLite path using only the loopback model.
    calls.push({ name: 'read', args: { path: 'missing-file-for-errors.txt' } })
    const failedTool = await turn(project, false, ['read'])
    assert.equal(failedTool.errors, 1)
    assert.deepEqual(failedTool.calls, [{ sequence: 1, name: 'read', state: 'error' }])

    for (const value of [null, 'yes']) {
      const request = crypto.randomUUID()
      const filename = value ? 'permitted.txt' : 'denied.txt'
      calls.push({ name: 'write', args: { path: filename, content: 'test' } })
      const session = await runtime.open()
      const prompts: string[] = []
      await runtime.send(
        session,
        request,
        'hello',
        folder,
        'offline/orbit-model',
        false,
        0,
        false,
        ['write'],
        undefined,
        {
          confirmTools: true,
          ask: async (q) => {
            prompts.push(q.title + ':' + q.detail)
            return value
          },
        },
      )
      await new Response(runtime.progress(request)).text()
      const result = await runtime.read(session)
      assert.deepEqual(prompts, ['write:' + filename], result.failure)
      if (value) assert.equal(readFileSync(join(folder, filename), 'utf8'), 'test')
      else assert.throws(() => readFileSync(join(folder, filename)), /ENOENT/)
    }
    const db = new Workspace(join(preview.dir, 'page-test.sqlite'))
    const events = new EventEmitter()
    const engine = new Engine(db, preview.dir, runtime, () => {
      const last = db.view('pi').runs.at(-1)
      if (last?.finished) events.emit('answer', last)
    })
    try {
      db.execute({ type: 'project.add', id: 'Test', folder, group: null, packs: [] })
      db.execute({ type: 'project.tools', project: 'Test', enabled: [] })
      const bot = db.execute({ type: 'staff.add', name: 'QA', role: 'Review', project: 'Test' })
      db.execute({ type: 'model.pick', id: bot, model: 'offline/orbit-model' })
      engine.start()
      async function send(access: 'read' | 'edit' | 'off') {
        db.execute({ type: 'project.pageAccess', project: 'Test', access })
        const done = once(events, 'answer', { signal: AbortSignal.timeout(12000) })
        await engine.execute({
          type: 'message.send',
          thread: bot,
          request: crypto.randomUUID(),
          prompt: 'Check project pages',
        })
        const [run] = await done
        assert.equal(run.result, 'finished')
      }
      calls.push({ name: 'orbit_pages', args: {} })
      await send('read')
      assert.deepEqual(exposed.at(-1), ['orbit_pages'])
      assert.match(replies.at(-1)!, /boards/)
      assert.deepEqual(db.view('pi').runs.at(-1)?.activity?.calls, [
        { sequence: 1, name: 'orbit_pages', state: 'ended' },
      ])
      db.execute({
        type: 'app.install',
        project: 'Test',
        manifest: {
          id: 'local',
          name: 'Local',
          version: 1,
          actions: [{ kind: 'prompt', id: 'check', name: 'Check', instructions: 'INSPECT_ONLY' }],
        },
      })
      calls.push({ name: 'orbit_pages', args: { app: 'local', action: 'check' } })
      await send('read')
      assert.match(replies.at(-1)!, /INSPECT_ONLY/)
      assert.equal(db.view('pi').runs.length, 2)
      calls.push({
        name: 'orbit_update',
        args: { op: 'board', app: 'triage', name: 'Triage', columns: ['New', 'Resolved'] },
      })
      await send('edit')
      assert.deepEqual(exposed.at(-1), ['orbit_pages', 'orbit_update'])
      assert.match(replies.at(-1)!, /revision/)
      const page = db.view('pi').pages![0]
      assert.equal(page.name, 'Triage')
      calls.push({
        name: 'orbit_update',
        args: { op: 'design', name: 'Dashboard', html: '<output>Preview</output>' },
      })
      await send('edit')
      assert.match(replies.at(-1)!, /pending/)
      assert.equal(db.library('Test').drafts[0].name, 'Dashboard')
      assert.ok(!db.library('Test').releases.some((d) => d.name === 'Dashboard'))
      calls.push({
        name: 'orbit_update',
        args: { op: 'item', id: page.id, revision: page.revision, title: 'Login', column: 1 },
      })
      await send('edit')
      assert.equal(db.page(page.id).items[0].title, 'Login')
      const pid = runtime.idleWorker(db.target(bot).session!)
      assert.ok(pid)
      calls.push({ name: 'orbit_pages', args: { id: page.id, actions: true } })
      await send('read')
      assert.match(replies.at(-1)!, /zero-based/)
      calls.push({
        name: 'orbit_update',
        args: {
          op: 'apply',
          id: page.id,
          revision: db.page(page.id).revision,
          operation: 'add',
          input: { title: 'Round trip', column: 0 },
        },
      })
      await send('edit')
      assert.equal(db.page(page.id).items[1].title, 'Round trip')
      const manifest = pluginPackage.parse({
        sdk: 1,
        id: 'dynamic',
        name: 'Dynamic',
        version: 1,
        agentEdit: true,
        fields: [
          { type: 'number', key: 'quantity', label: 'Quantity' },
          { type: 'flag', key: 'done', label: 'Done' },
        ],
        view: {
          layout: 'cards',
          title: 'quantity',
          actions: [{ id: 'complete', field: 'done', label: 'Complete', value: true }],
        },
      })
      db.execute({ type: 'plugin.install', project: 'Test', manifest, current: 0, approve: digest(manifest) })
      const dynamic = db.execute({
        type: 'page.create',
        project: 'Test',
        app: manifest.id,
        action: 'entries',
        name: 'SDK',
      })
      calls.push({ name: 'orbit_pages', args: { id: dynamic, actions: true } })
      await send('read')
      assert.match(replies.at(-1)!, /quantity/)
      calls.push({
        name: 'orbit_update',
        args: {
          op: 'apply',
          operation: 'add',
          id: dynamic,
          revision: db.page(dynamic).revision,
          input: { quantity: 7, done: false },
        },
      })
      await send('edit')
      const current = db.page(dynamic)
      assert.equal(current.items[0].quantity, 7)
      calls.push({
        name: 'orbit_update',
        args: {
          op: 'apply',
          operation: 'complete',
          id: dynamic,
          revision: current.revision,
          input: { id: current.items[0].id },
        },
      })
      await send('edit')
      assert.equal(db.page(dynamic).items[0].done, true)
      await send('off')
      assert.equal(runtime.idleWorker(db.target(bot).session!), pid)
      assert.deepEqual(exposed.at(-1), [])
      const url = 'http://127.0.0.1:' + address.port + '/mcp'
      mkdirSync(join(folder, '.pi'), { recursive: true })
      writeFileSync(
        join(folder, '.pi', 'mcp.json'),
        JSON.stringify({ mcpServers: { local: { url, exposure: 'direct' } } }),
      )
      const root = db.project('Test').folder
      const serverInfo = (await connectors(root))[0]
      const available = (await inspectConnector(root, 'local', url)).available
      assert.deepEqual(
        available.map((t) => t.name),
        ['lookup'],
      )
      const input = {
        thread: bot,
        revision: serverInfo.revision!,
        tool: 'lookup',
        signature: available[0].signature,
        arguments: { query: 'exact' },
        prompt: 'Check local lookup',
      }
      await assert.rejects(engine.askConnector('Test', 'local', url, input), /읽기/)
      db.execute({ type: 'project.tools', project: 'Test', enabled: ['read'] })
      const done = once(events, 'answer', { signal: AbortSignal.timeout(15000) })
      calls.push({ name: 'orbit_mcp', args: {} }, { name: 'orbit_mcp', args: {} })
      await engine.askConnector('Test', 'local', url, input)
      const [run] = await done
      assert.equal(run.phase, 'done')
      assert.deepEqual(exposed.at(-1), ['orbit_mcp'])
      assert.ok(replies.some((t) => t.includes('MCP response verified')))
      assert.deepEqual(mcpCalls, [{ name: 'lookup', arguments: { query: 'exact' } }])
      await send('off')
      assert.deepEqual(exposed.at(-1), ['read'])
      assert.ok(db.view('pi').usage?.[bot]?.models?.['offline/orbit-model'])
    } finally {
      await engine.close()
      db.close()
    }
  },
)
