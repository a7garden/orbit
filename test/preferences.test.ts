import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, realpathSync, mkdirSync, rmSync, writeFileSync, symlinkSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { Workspace } from '../workspace.ts'
import { command } from '../shared/model.ts'
import { openingSurface, defaults, forThread } from '../shared/preferences.ts'
import type { AgentRuntime } from '../server/runtime.ts'
import { Engine } from '../server/engine.ts'
import { createAPI } from '../server/api.ts'
import { alertFor, duringQuietHours } from '../shared/alerts.ts'
import { Storage, makeSnapshot, restoreSnapshot } from '../server/storage.ts'
import { changeConnector, connectors, inspectConnector } from '../server/connections.ts'
import { address } from '../shared/browser.ts'
import { terminalCopy } from '../shared/terminal-style.ts'
import { summarizeUsage } from '../shared/usage.ts'

function setup(t: TestContext) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'orbit-preferences-')))
  const db = new Workspace(join(root, 'orbit.sqlite'))
  t.after(() => {
    db.close()
    rmSync(root, { recursive: true, force: true })
  })
  const folder = join(root, 'project')
  mkdirSync(folder)
  db.execute({ type: 'project.add', id: 'P', folder, group: null, packs: [] })
  const add = (name: string, project: string | null = 'P') =>
    db.execute({ type: 'staff.add', name, project, role: 'Non-public instruction' })
  const a = add('A'),
    b = add('B'),
    external = add('External', null)
  const send = (thread = a, prompt = '안녕하세요', now = Date.now()) =>
    db.execute({ type: 'message.send', thread, prompt, request: randomUUID() }, now)
  return { db, root, folder, a, b, external, send }
}
test('partial host policy changes persist, validate strictly and cannot reset unrelated values', (t) => {
  const { db, root } = setup(t)
  const set = (patch: unknown) => db.execute(command.parse({ type: 'preferences.host', patch }))
  set({ parallel: 1, tools: ['read'], surface: 'terminal' })
  set({ autoTitle: true })
  for (const patch of [
    { parallel: 0 },
    { tools: ['read', 'read'] },
    { tools: ['exec'] },
    { unknown: 'true' },
    { backupDays: 3 },
    { model: 'not a provider' },
    { surface: 'shell' },
  ])
    assert.throws(() => set(patch))
  const second = new Workspace(join(root, 'orbit.sqlite'))
  try {
    assert.deepEqual(second.policy(), {
      ...defaults,
      parallel: 1,
      tools: ['read'],
      surface: 'terminal',
      autoTitle: true,
    })
  } finally {
    second.close()
  }
})
test('opening precedence: explicit, previous if enabled, thread, project, host; archive never opens a terminal', (t) => {
  const { db, a, external } = setup(t)
  db.execute({ type: 'preferences.host', patch: { surface: 'terminal' } })
  db.execute({ type: 'preferences.project', project: 'P', patch: { surface: 'chat' } })
  const surface = (id: string, last?: 'chat' | 'terminal', explicit?: 'chat' | 'terminal') => {
    const v = db.view('preview')
    return openingSurface(
      v,
      v.threads.find((t) => t.id === id)!,
      last,
      explicit,
    )
  }
  assert.equal(surface(external), 'terminal')
  assert.equal(surface(a), 'chat')
  db.execute({ type: 'preferences.thread', id: a, patch: { surface: 'terminal' } })
  assert.equal(surface(a), 'terminal')
  assert.equal(surface(a, 'chat'), 'chat')
  assert.equal(surface(a, 'chat', 'terminal'), 'terminal')
  db.execute({ type: 'preferences.host', patch: { reopen: 'default' } })
  assert.equal(surface(a, 'chat'), 'terminal')
  db.execute({ type: 'preferences.host', patch: { reopen: 'ask' } })
  assert.equal(surface(a, 'terminal'), 'ask')
  assert.equal(surface(a, 'chat', 'terminal'), 'terminal')
  db.execute({ type: 'staff.archive', id: a, archived: true })
  assert.equal(surface(a, 'chat', 'terminal'), 'chat')
})
test('thread may narrow but not elevate project or host limits; approval and model are frozen at enqueue', (t) => {
  const { a, b, db, send } = setup(t)
  db.execute({
    type: 'preferences.host',
    patch: { tools: ['read', 'write', 'edit'], model: 'provider/base' },
  })
  db.execute({
    type: 'preferences.project',
    project: 'P',
    patch: { native: false, approve: true, browser: false, model: 'provider/work', pages: false },
  })
  db.execute({ type: 'project.tools', project: 'P', enabled: ['read', 'edit', 'bash'] })
  db.execute({
    type: 'preferences.thread',
    id: a,
    patch: { tools: ['read', 'write', 'bash'], browser: true, native: true, approve: false, pages: true },
  })
  const view = db.view('preview')
  const effective = db.effective(db.target(a))
  assert.deepEqual(
    forThread(
      view,
      view.threads.find((t) => t.id === a)!,
    ),
    effective,
  )
  assert.deepEqual(effective.tools, ['read'])
  assert.equal(effective.browser || effective.native || effective.pages, false)
  assert.equal(effective.approve, true)
  assert.deepEqual(db.allowedTools(db.target(b)), ['read', 'edit'])
  assert.throws(
    () =>
      db.execute({ type: 'message.send', request: randomUUID(), thread: a, prompt: 'P', nativeApp: 'Notes' }),
    /차단/,
  )
  const id = send()
  assert.equal(db.run(id).phase, 'approval')
  assert.equal(db.run(id).model, 'provider/work')
  db.execute({ type: 'model.pick', id: a, model: 'provider/thread' })
  assert.equal(db.run(send()).model, 'provider/thread')
  assert.equal(db.run(id).model, 'provider/work')
})
test('delegation requires review, never forwards prior body or crosses a project, and enforces depth', (t) => {
  const { db, a, b, external, send } = setup(t)
  const id = send(a, 'private prompt')
  const cmd = {
    type: 'run.delegate',
    id,
    thread: b,
    prompt: 'approved summary',
    request: randomUUID(),
  } as const
  assert.throws(() => db.execute(cmd))
  assert.equal(db.claim()?.id, id)
  db.finish(id, 'done', 'private output')
  assert.throws(() => db.execute({ ...cmd, thread: external }))
  assert.throws(() => db.execute({ ...cmd, thread: a }))
  const child = db.execute(cmd)
  assert.equal(db.execute(cmd), child)
  const row = db.run(child)
  assert.equal(row.parent_run, id)
  assert.equal(row.depth, 1)
  assert.equal(row.phase, 'approval')
  assert.equal(db.claim(), null)
  assert.doesNotMatch(JSON.stringify(row), /private (prompt|output)/)
  db.execute({ type: 'preferences.host', patch: { delegation: 0 } })
  const approve = { type: 'run.review', decision: 'approve', id: child, revision: row.revision } as const
  assert.throws(() => db.execute(approve), /위임/)
  db.execute({ type: 'preferences.host', patch: { delegation: 1 } })
  db.execute(approve)
  assert.equal(db.claim()?.id, child)
  db.finish(child, 'done', 'complete')
  assert.throws(() => db.execute({ ...cmd, id: child, thread: a, request: randomUUID() }), /위임/)
})
test('search beyond the active window, literal wildcards, scoped anchors, and no hidden context in exports', (t) => {
  const { db, a, b, send } = setup(t)
  const ids = []
  for (let i = 0; i < 46; i++) {
    const id = send(a, 'test ' + i, 1000 + i)
    ids.push(id)
    assert.equal(db.claim()?.id, id)
    db.finish(id, 'done', i === 0 ? 'Find 한글_100%' : 'hello', 2000 + i)
  }
  const first = db.messages({ q: 'TeSt' })
  assert.equal(first.hits.length, 40)
  assert.equal(first.more, true)
  const next = db.messages({ q: 'test', before: first.hits.at(-1)!.cursor })
  assert.equal(next.hits.length, 6)
  assert.equal(new Set([...first.hits, ...next.hits].map((x) => x.id)).size, 46)
  assert.equal(
    db.messages({ q: '한글_100%', thread: a, project: 'P', phase: 'done', from: 1000, until: 1001 }).hits[0]
      .id,
    ids[0],
  )
  assert.equal(db.messages({ q: '%', thread: b }).hits.length, 0)
  assert.equal(db.messages({ q: 'instruction' }).hits.length, 0)
  assert.equal(db.view('pi', 1, a, ids[0]).runs.length, 2)
  assert.equal(db.view('pi', 1, b, ids[0]).runs.length, 0)
  assert.equal(db.view('pi', 1, b).completed?.[0].id, ids.at(-1))
  assert.doesNotMatch(JSON.stringify(db.transcript(a)), /Non-public/)
  assert.equal(db.transcript(a).messages.length, 46)
})
test('queued and recovering requests receive current coding limits; revoked delegation is not replayed', async (t) => {
  const { root, db, a, b, external, send } = setup(t)
  const parent = send(a)
  db.claim()
  db.finish(parent, 'done', 'ok')
  const child = db.execute({
    type: 'run.delegate',
    id: parent,
    thread: b,
    prompt: 'forward',
    request: randomUUID(),
  })
  db.execute({ type: 'run.review', id: child, decision: 'approve', revision: db.run(child).revision })
  const second = send(a)
  for (const id of [child, second]) {
    const row = db.claim()!
    assert.equal(row.id, id)
    db.bind(row.thread, 'pi:durable:' + randomUUID())
    db.running(id)
  }
  const queued = send(external)
  db.execute({ type: 'preferences.host', patch: { tools: ['read', 'edit'], delegation: 0 } })
  db.execute({ type: 'preferences.thread', id: a, patch: { tools: ['read'] } })
  const calls: Parameters<AgentRuntime['send']>[] = []
  const runtime: AgentRuntime = {
    open: async () => randomUUID(),
    send: async (...args) => {
      calls.push(args)
    },
    read: async () => ({ state: 'working', answers: [] }),
    stop: async () => true,
  }
  const engine = new Engine(db, root, runtime, () => {}, true)
  try {
    engine.start()
    await engine.settle()
    assert.equal(db.run(child).phase, 'uncertain')
    assert.equal(calls.length, 2)
    const recovered = calls.find((c) => c[1] === second)!
    assert.equal(recovered[7], true)
    assert.equal(recovered[2], '')
    assert.deepEqual(recovered[8], ['read'])
    assert.deepEqual(calls.find((c) => c[1] === queued)?.[8], ['read', 'edit'])
  } finally {
    await engine.close()
  }
})
test('host concurrency applies to new jobs and work in progress does not block read-only access', async (t) => {
  const { db, a, b, root, send } = setup(t)
  const runtime = {
    open: async () => randomUUID(),
    send: async () => {},
    read: async () => ({ state: 'working' as const, answers: [] }),
    stop: async () => true,
  }
  const engine = new Engine(db, root, runtime, () => {}, true)
  db.execute({ type: 'preferences.host', patch: { parallel: 1 } })
  send(a)
  send(b)
  engine.tick()
  await engine.settle()
  assert.equal(db.inFlight().length, 1)
  assert.equal(engine.beginSnapshot(), false)
  db.execute({ type: 'preferences.host', patch: { parallel: 2 } })
  engine.tick()
  await engine.settle()
  assert.equal(db.inFlight().length, 2)
  db.execute({ type: 'preferences.host', patch: { parallel: 1 } })
  engine.tick()
  await engine.close()
  assert.equal(db.inFlight().length, 2)
})
test('archive is reversible and preserves referenced folders and history; active conversations cannot be removed', (t) => {
  const { db, send, folder } = setup(t)
  db.execute({ type: 'preferences.host', patch: { autoTitle: true } })
  const id = db.execute({ type: 'session.add', project: 'P', name: '새 세션' })
  const task = send(id, 'First\nmessage')
  assert.equal(db.target(id).name, 'First message')
  assert.throws(() => db.execute({ type: 'session.archive', id, archived: true }))
  db.claim()
  db.finish(task, 'done', 'visible')
  db.execute({ type: 'session.archive', id, archived: true })
  assert.throws(() => send(id))
  db.execute({ type: 'session.archive', id, archived: false })
  assert.equal(db.target(id).paused, 0)
  assert.equal(db.run(task).result, 'visible')
  assert.ok(existsSync(folder))
})
test('deleted project pages can be recovered with fresh revisions; purge requires the trash revision', (t) => {
  const { db } = setup(t)
  db.execute({
    type: 'app.install',
    project: 'P',
    manifest: {
      version: 1,
      id: 'todos',
      name: 'Tasks',
      actions: [{ id: 'todo', kind: 'board', name: 'Tasks', columns: ['Ready', 'Done'] }],
    },
  })
  const page = db.execute({ type: 'page.create', project: 'P', app: 'todos', action: 'todo', name: 'Page' })
  const remove = () => db.execute({ type: 'page.remove', id: page, revision: db.page(page).revision })
  const first = db.page(page)
  remove()
  assert.throws(() => db.page(page))
  const saved = db.view('pi').trash![0]
  assert.throws(() => db.execute({ type: 'trash.restore', id: page, revision: first.revision }))
  db.execute({ type: 'trash.restore', id: page, revision: saved.revision })
  assert.notEqual(db.page(page).revision, first.revision)
  assert.equal(db.page(page).name, first.name)
  remove()
  assert.throws(() => db.execute({ type: 'trash.purge', id: page, revision: saved.revision }))
  db.execute({ type: 'trash.purge', id: page, revision: db.view('pi').trash![0].revision })
  assert.deepEqual(db.view('pi').trash, [])
})
test('archiving an automation cancels waiting work without dropping history and restore stays paused', (t) => {
  const { db, a } = setup(t)
  const id = db.execute({
    type: 'automation.save',
    name: 'daily',
    thread: a,
    prompt: 'check',
    schedule: { kind: 'manual' },
    approval: true,
  })
  const task = db.execute({ type: 'automation.run', id, request: randomUUID() })
  db.execute({ type: 'automation.archive', id, archived: true })
  assert.equal(db.run(task).phase, 'cancelled')
  assert.throws(() => db.execute({ type: 'automation.pause', id, paused: false }))
  db.execute({ type: 'automation.archive', id, archived: false })
  assert.equal(db.view('preview').automations[0].paused, 1)
})
test('notification categories, quiet hours spanning midnight, and mandatory automation review', (t) => {
  const { db, a } = setup(t)
  const id = db.execute({
    type: 'automation.save',
    name: 'QA',
    thread: a,
    prompt: 'new',
    schedule: { kind: 'manual' },
    approval: false,
  })
  db.execute({ type: 'preferences.host', patch: { requireApproval: true } })
  const row = db.run(db.execute({ type: 'automation.run', id, request: randomUUID() }))
  assert.equal(alertFor(row), 'approval')
  assert.equal(alertFor({ ...row, phase: 'done' }), 'automation')
  assert.equal(alertFor({ ...row, phase: 'failed' }), 'automationError')
  assert.equal(alertFor({ ...row, phase: 'queued', resume_at: 42 }), 'limit')
  assert.equal(alertFor({ ...row, phase: 'cancelled' }), undefined)
  for (const [at, expected] of [
    ['22:00', true],
    ['03:00', true],
    ['08:00', false],
    ['21:59', false],
  ] as const)
    assert.equal(duringQuietHours(at, '22:00', '08:00'), expected)
})
test('snapshots are quiescent and exclude logins, original folders and symlinks; restore into a new location only', async (t) => {
  const { root, db, a, send } = setup(t)
  const engine = new Engine(db, join(root, 'staff'))
  const store = new Storage(root, engine)
  const id = send()
  await assert.rejects(store.create(), /대기 중/)
  db.claim()
  db.finish(id, 'done', 'backup test')
  db.execute({
    type: 'automation.save',
    name: 'QA',
    thread: a,
    prompt: 'review',
    schedule: { kind: 'manual' },
    approval: false,
  })
  mkdirSync(join(root, 'spaces'))
  writeFileSync(join(root, 'spaces', 'login'), 'excluded')
  const snapshot = store.create()
  assert.equal((await store.info()).busy, true)
  await assert.rejects(store.create())
  await assert.rejects(engine.execute({ type: 'thread.pause', id: a, paused: true }), /백업/)
  const name = await snapshot
  const dir = join(root, 'backups', name)
  assert.deepEqual(await store.list(), [name])
  assert.equal(existsSync(join(dir, 'spaces')), false)
  assert.equal(existsSync(join(dir, 'project')), false)
  await assert.rejects(restoreSnapshot(dir, root))
  await assert.rejects(store.restore('../other'))
  const restored = await store.restore(name)
  const copy = new Workspace(join(restored, 'orbit.sqlite'))
  try {
    assert.equal(copy.view('offline').automations[0].paused, 1)
    assert.equal(copy.run(id).phase, 'done')
    assert.equal(copy.claim(), null)
    assert.equal(db.run(id).phase, 'done')
  } finally {
    copy.close()
  }
  writeFileSync(join(dir, 'manifest.json'), '{}')
  await assert.rejects(store.restore(name), /무결성/)
  mkdirSync(join(root, 'sessions'))
  symlinkSync(join(root, 'spaces'), join(root, 'sessions', 'leak'))
  await assert.rejects(makeSnapshot(root), /링크/)
  assert.deepEqual(await store.list(), [name])
  await store.close()
  await engine.close()
})
test('restore checks the bytes of submitted SDK sessions and removes an invalid destination', async (t) => {
  const { root, db, a } = setup(t)
  const id = randomUUID()
  db.bind(a, 'pi:' + id)
  const dir = join(root, 'sessions', id)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, '.submitted'), 'sent')
  await assert.rejects(makeSnapshot(root), /세션/)
  const file = '2026-01-01T00_00_00.000Z_' + id + '.jsonl'
  writeFileSync(join(dir, file), '{"id":"a"}\n')
  const backup = join(root, 'backups', await makeSnapshot(root))
  const restored = join(root, 'copy')
  await restoreSnapshot(backup, restored)
  assert.ok(existsSync(join(restored, 'sessions', id, file)))
  writeFileSync(join(backup, 'sessions', id, file), '{"id":"b"}\n')
  const failed = join(root, 'failed')
  await assert.rejects(restoreSnapshot(backup, failed), /무결성/)
  assert.equal(existsSync(failed), false)
})
test('query and backup endpoints have the same origin and client-header requirements as other settings', async (t) => {
  const { db, root, send } = setup(t)
  const engine = new Engine(db, root)
  const host = '127.0.0.1:47822'
  const app = createAPI(
    engine,
    host,
    new EventTarget(),
    root,
    undefined,
    undefined,
    new Storage(root, engine),
  )
  const id = send()
  db.claim()
  db.finish(id, 'done', 'ok')
  const headers = { host, 'X-Orbit-Client': '1' }
  assert.equal((await app.request('/api/messages', { headers: { host } })).status, 403)
  assert.equal((await app.request('/api/messages?q=abc&bad=1', { headers })).status, 400)
  assert.equal((await app.request('/api/messages', { headers })).status, 200)
  assert.equal(
    (
      await app.request('/api/storage/backup', {
        method: 'POST',
        headers: { ...headers, origin: 'https://other.test' },
      })
    ).status,
    403,
  )
  assert.equal((await app.request('/api/storage/backup', { method: 'POST', headers })).status, 200)
})
test('MCP metadata hides secrets, refuses symlinks, never launches commands, and only probes the confirmed loopback endpoint', async (t) => {
  const { folder } = setup(t)
  const methods: string[] = []
  const server = createServer(async (req, res) => {
    let body = ''
    for await (const c of req) body += c
    const { method, id } = JSON.parse(body)
    methods.push(method)
    if (!id) {
      res.writeHead(202)
      res.end()
      return
    }
    res.setHeader('content-type', 'application/json')
    res.end(
      JSON.stringify({
        jsonrpc: '2.0',
        id,
        result:
          id === 1
            ? { protocolVersion: '2025-06-18' }
            : { tools: [{ name: 'read', description: 'private' }] },
      }),
    )
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.closeAllConnections()
    server.close()
  })
  const addr = server.address()
  assert.ok(addr && typeof addr === 'object')
  const url = 'http://127.0.0.1:' + addr.port + '/mcp'
  mkdirSync(join(folder, '.pi'))
  const path = join(folder, '.pi', 'mcp.json')
  writeFileSync(
    path,
    JSON.stringify({
      mcpServers: {
        local: { url },
        secret: { url, headers: { value: 'private' } },
        shell: { command: 'private', args: ['private'] },
      },
    }),
  )
  const items = await connectors(folder)
  assert.equal(items.length, 3)
  assert.doesNotMatch(JSON.stringify(items), /private/)
  await assert.rejects(inspectConnector(folder, 'secret', url))
  await assert.rejects(inspectConnector(folder, 'local', url + '/'))
  assert.deepEqual(methods, [])
  assert.deepEqual((await inspectConnector(folder, 'local', url)).tools, ['read'])
  assert.deepEqual(methods, ['initialize', 'notifications/initialized', 'tools/list'])
  const revision = items.find((i) => i.name === 'local')!.revision!
  await changeConnector(folder, 'local', revision, { tool: 'read', exposure: 'hidden' })
  await assert.rejects(changeConnector(folder, 'shell', revision, { enabled: false }))
  const updated = await connectors(folder)
  assert.equal(updated.find((i) => i.name === 'local')?.rules.read, 'hidden')
  const current = updated[0].revision!
  await assert.rejects(changeConnector(folder, 'shell', current, { command: 'replace' }))
  await assert.rejects(changeConnector(folder, 'new', current, { enabled: true }))
  await changeConnector(folder, 'local', current, { enabled: false })
  await assert.rejects(inspectConnector(folder, 'local', url))
  assert.deepEqual(methods, ['initialize', 'notifications/initialized', 'tools/list'])
  assert.doesNotMatch(JSON.stringify(await connectors(folder)), /private/)
  rmSync(path)
  symlinkSync('/dev/null', path)
  await assert.rejects(connectors(folder))
})
test('terminal copy strips only a shared indentation, without changing source by default', () => {
  const lines = '  one\n    two\n\n  three'
  assert.equal(terminalCopy(lines, false), lines)
  assert.equal(terminalCopy(lines, true), 'one\n  two\n\nthree')
  assert.equal(terminalCopy('  one\n\ttwo', true), '  one\n\ttwo')
})
test('browser search uses the selected service; usage groups by project and attributes each session once', (t) => {
  assert.equal(address('localhost:3000', 'naver'), 'http://localhost:3000')
  assert.equal(address('example.com', 'google'), 'https://example.com')
  assert.equal(address('hello there', 'duckduckgo'), 'https://duckduckgo.com/?q=hello%20there')
  const { db, a, b } = setup(t)
  const stats = {
    model: 'provider/model',
    total: 10,
    input: 4,
    output: 6,
    at: 1,
    context: null,
    capacity: 100,
  }
  db.recordUsage(a, stats)
  db.recordUsage(b, stats)
  assert.equal(summarizeUsage(db.view('pi'), 'thread').length, 2)
  assert.deepEqual(summarizeUsage(db.view('pi'), 'project'), [
    { key: 'P', name: 'P', total: 20, input: 8, output: 12 },
  ])
})
