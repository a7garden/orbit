import { strict as assert } from 'node:assert'
import { test, type TestContext } from 'node:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { Workspace } from '../workspace.ts'
import { Engine } from '../server/engine.ts'
import { createAPI } from '../server/api.ts'
import { agentCatalog } from '../server/coding-agents.ts'
import { command, projectApp } from '../shared/model.ts'

const manifest = projectApp.parse({
  version: 1,
  id: 'qa',
  name: '검증',
  actions: [
    { id: 'bugs', kind: 'board', name: '결함 목록', columns: ['접수', '수정'] },
    { id: 'run', kind: 'prompt', name: '점검', instructions: '변경 사항 확인' },
  ],
})
function setup(t: TestContext) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'orbit-apps-')))
  const path = join(dir, 'data.sqlite')
  const db = new Workspace(path)
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const add = (project: string) => {
    const folder = join(dir, project)
    mkdirSync(folder)
    db.execute({ type: 'project.add', id: project, folder, group: null, packs: [] })
    return db.execute({ type: 'project.session', project, name: '작업' })
  }
  const a = add('A'),
    b = add('B')
  db.execute({ type: 'app.install', project: 'A', manifest })
  return { db, dir, path, a, b }
}

test('external CLI app access is opt-in and revoked without restarting the turn', (t) => {
  const { db, a } = setup(t)
  db.execute({ type: 'preferences.thread', id: a, patch: { engine: 'claude' } })
  db.execute({ type: 'project.pageAccess', project: 'A', access: 'read' })
  db.execute({ type: 'message.send', thread: a, request: crypto.randomUUID(), prompt: 'view' })
  const row = db.claim()!
  db.running(row.id)
  const issue = () => db.pageBridge(row, null, () => {})
  assert.equal(issue(), undefined)
  const allow = (externalApps: boolean) =>
    db.execute({ type: 'preferences.project', project: 'A', patch: { externalApps } })
  allow(true)
  const bridge = issue()!
  assert.deepEqual(bridge.tools, ['orbit_pages'])
  const query = { type: 'page-tool', task: 1, tool: 'orbit_pages', args: {} } as const
  assert.ok(bridge.invoke(query))
  allow(false)
  assert.throws(() => bridge.invoke({ ...query, task: 2 }), /권한/)
})

test('page tools enforce live project, grant, version and task identity even after reopening', (t) => {
  const { db, path, a } = setup(t)
  const session = 'pi:durable:' + crypto.randomUUID()
  db.bind(a, session)
  db.execute({ type: 'message.send', thread: a, request: crypto.randomUUID(), prompt: 'Triage' })
  const run = db.claim()!
  db.running(run.id)
  const changed = () => {}
  assert.equal(db.pageBridge(run, session, changed), undefined)
  const grant = (access: 'off' | 'read' | 'edit') =>
    db.execute(command.parse({ type: 'project.pageAccess', project: 'A', access }))
  grant('read')
  const read = db.pageBridge(run, session, changed)!
  assert.deepEqual(read.tools, ['orbit_pages'])
  const board = {
    type: 'page-tool',
    task: 1,
    tool: 'orbit_update',
    args: { op: 'board', app: 'review', name: 'Review', columns: ['Todo', 'Done'] },
  } as const
  assert.throws(() => read.invoke(board), /권한/)
  const other = db.execute({
    type: 'page.create',
    project: 'B',
    app: 'boards',
    action: 'tasks',
    name: 'Secret',
  })
  const query = { type: 'page-tool', task: 2, tool: 'orbit_pages', args: {} } as const
  assert.doesNotMatch(read.invoke(query), /Secret/)
  assert.throws(() => read.invoke({ ...query, args: { id: other } }), /프로젝트/)
  assert.throws(() => read.invoke({ ...query, args: { project: 'B' } }))
  grant('edit')
  assert.throws(() => read.invoke(board), /권한/)
  const edit = db.pageBridge(run, session, changed)!
  for (const restricted of [{ automation: 'job' }, { speaker: 'member' }, { native_app: 'Notes' }])
    assert.equal(db.pageBridge({ ...run, ...restricted }, session, changed), undefined)
  assert.equal(db.pageBridge(run, 'pi:' + crypto.randomUUID(), changed), undefined)
  const result = edit.invoke(board)
  const page = JSON.parse(result)
  const reopened = new Workspace(path)
  try {
    assert.equal(reopened.pageBridge(run, session, changed)!.invoke(board), result)
    assert.equal(reopened.view('pi').pages!.filter((p) => p.project === 'A').length, 1)
  } finally {
    reopened.close()
  }
  const rename = { op: 'rename', ...page, name: 'Updated' }
  assert.throws(() => edit.invoke({ ...board, args: rename }), /이미/)
  assert.throws(
    () =>
      edit.invoke({ ...board, task: 3, args: { ...rename, id: other, revision: db.page(other).revision } }),
    /프로젝트/,
  )
  for (const args of [
    { op: 'remove', ...page },
    { op: 'run', ...page },
    { ...rename, project: 'B' },
    { ...board.args, app: 'bad', columns: ['x', 'x'] },
  ]) {
    assert.throws(() => edit.invoke({ ...board, task: 4, args }))
  }
  assert.equal(db.page(other).name, 'Secret')
  const created = JSON.parse(
    edit.invoke({ ...board, task: 5, args: { op: 'item', ...page, title: 'QA', column: 0 } }),
  )
  assert.equal(db.page(page.id).items[0].id, created.item)
  db.execute({ type: 'page.rename', id: page.id, revision: created.revision, name: 'Human' })
  assert.throws(
    () => edit.invoke({ ...board, task: 6, args: { ...rename, revision: created.revision } }),
    /변경/,
  )
  assert.equal(db.page(page.id).name, 'Human')
  const latest = JSON.parse(edit.invoke({ ...query, args: { id: page.id } }))
  edit.invoke({
    ...board,
    task: 7,
    args: { op: 'item', id: page.id, revision: latest.revision, item: created.item, title: 'QA', column: 1 },
  })
  assert.equal(db.page(page.id).items[0].column, 1)
  const extra = JSON.parse(
    edit.invoke({ ...board, task: 8, args: { op: 'create', app: 'qa', action: 'bugs', name: 'Open' } }),
  )
  edit.invoke({ ...board, task: 9, args: { op: 'rename', ...extra, name: 'Closed' } })
  assert.equal(db.page(extra.id).name, 'Closed')
  assert.deepEqual(db.page(extra.id).items, [])
  assert.throws(() =>
    edit.invoke({
      ...board,
      task: 10,
      args: { op: 'item', ...extra, item: crypto.randomUUID(), title: 'X', column: 0 },
    }),
  )
  const actions = JSON.parse(edit.invoke({ ...query, args: { id: page.id, actions: true } }))
  assert.deepEqual(
    actions.actions.map((op: { operation: string }) => op.operation),
    ['add', 'update'],
  )
  assert.equal(actions.actions[0].input.properties.column.type, 'integer')
  assert.throws(() => edit.invoke({ ...query, args: { id: other, actions: true } }), /프로젝트/)
  assert.deepEqual(
    JSON.parse(edit.invoke({ ...query, args: { search: 'hUmAn' } })).pages.map((p: { id: string }) => p.id),
    [page.id],
  )
  const apply = {
    ...board,
    task: 11,
    args: {
      op: 'apply',
      id: page.id,
      revision: actions.revision,
      operation: 'update',
      input: { title: 'Fixed', column: 0, item: created.item },
    },
  }
  for (const invalid of [
    { operation: 'constructor' },
    { operation: 'drop' },
    { input: { ...apply.args.input, column: 5 } },
    { input: { ...apply.args.input, project: 'B' } },
    { id: other },
  ]) {
    assert.throws(() => edit.invoke({ ...apply, args: { ...apply.args, ...invalid } }))
  }
  assert.equal(db.page(page.id).revision, actions.revision)
  const updated = edit.invoke(apply)
  assert.equal(edit.invoke(apply), updated)
  assert.equal(db.page(page.id).items[0].title, 'Fixed')
  assert.throws(() => edit.invoke({ ...apply, task: 12 }), /변경/)
  grant('read')
  assert.throws(() => edit.invoke(apply), /권한/)
  assert.throws(() => edit.invoke(board), /권한/)
  grant('off')
  assert.throws(() => edit.invoke(query), /권한/)
  grant('edit')
  db.finish(run.id, 'done', 'done')
  assert.throws(() => edit.invoke(query), /권한/)
})

test('authorized agents inspect the same live view as the UI for every app, without executing prompts', async (t) => {
  const { db, dir, a, b } = setup(t)
  const host = '127.0.0.1:47821',
    headers = { host, 'X-Orbit-Client': '1' }
  const api = createAPI(new Engine(db, dir), host, new EventTarget(), dir)
  const session = 'pi:durable:' + crypto.randomUUID()
  db.bind(a, session)
  db.execute({ type: 'message.send', thread: a, request: crypto.randomUUID(), prompt: 'Private input' })
  const run = db.claim()!
  db.running(run.id)
  db.execute({ type: 'project.pageAccess', project: 'A', access: 'read' })
  const bridge = db.pageBridge(run, session, () => assert.fail('read triggered write'))!
  const inspect = (args: unknown) =>
    JSON.parse(bridge.invoke({ type: 'page-tool', task: 1, tool: 'orbit_pages', args }))
  const get = async (path: string) => (await api.request(path, { headers })).json()
  const installed = (await get('/api/apps?project=A')) as import('../shared/model.ts').ProjectApp[]
  for (const app of installed)
    for (const action of app.actions) {
      const target = { app: app.id, action: action.id }
      const view = await get('/api/apps/inspect?' + new URLSearchParams({ project: 'A', ...target }))
      assert.deepEqual(inspect(target), {
        ...view,
        kind: action.kind,
        ...('columns' in action ? { columns: action.columns } : {}),
        next: null,
      })
      const id = db.execute({ type: 'page.create', project: 'A', name: action.name, ...target })
      const page = await get('/api/pages/' + id)
      assert.deepEqual(await get('/api/pages/' + id + '/actions'), inspect({ id, actions: true }))
      assert.deepEqual(
        await get('/api/things?project=A&q=' + encodeURIComponent(id)),
        inspect({ search: id }),
      )
      const snapshot = inspect({ id })
      assert.deepEqual(snapshot.items, page.items)
      assert.deepEqual(snapshot.definition, action)
      assert.equal(snapshot.revision, page.revision)
      assert.doesNotMatch(JSON.stringify(snapshot), /Private input/)
      if (action.kind === 'threads') {
        assert.deepEqual(
          snapshot.items.map((r: { id: string }) => r.id),
          [a],
        )
        assert.ok(!JSON.stringify(snapshot.items).includes(b))
        for (let i = 0; i < 31; i++)
          db.execute({ type: 'project.session', project: 'A', name: 'Session ' + i })
        const updated = inspect({ id })
        assert.equal(updated.revision, page.revision)
        assert.equal(updated.next, 30)
        const rest = inspect({ id, offset: updated.next })
        assert.equal(rest.next, null)
        assert.deepEqual([...updated.items, ...rest.items], (await get('/api/pages/' + id)).items)
      }
      if (action.kind === 'runs') assert.equal(snapshot.items[0].id, run.id)
    }
  assert.throws(() => inspect({ app: 'qa' }))
  assert.throws(() => inspect({ app: 'qa', action: 'run', id: a }))
  assert.throws(() => inspect({ app: 'qa', action: 'run', project: 'B' }))
  assert.throws(() => inspect({ app: 'qa', action: 'missing' }))
  assert.equal(db.view('pi').runs.length, 1)
})

test('project apps reject executable manifests, duplicate actions and cross-project dispatch', (t) => {
  const { db, a, b } = setup(t)
  for (const value of [
    { ...manifest, script: 'code' },
    { ...manifest, version: 2 },
    { ...manifest, actions: [...manifest.actions, ...manifest.actions] },
  ])
    assert.equal(projectApp.safeParse(value).success, false)
  assert.throws(() => db.execute({ type: 'app.install', project: 'A', manifest }))
  assert.throws(() =>
    db.execute({ type: 'app.install', project: 'B', manifest: { ...manifest, id: 'coding' } }),
  )
  const run = command.parse({
    type: 'app.run',
    project: 'A',
    app: 'qa',
    action: 'run',
    thread: a,
    request: crypto.randomUUID(),
    input: '메뉴',
  })
  assert.ok(run.type === 'app.run')
  assert.throws(() => db.execute({ ...run, thread: b }))
  assert.throws(() => db.execute({ ...run, project: 'B', thread: b }))
  const id = db.execute(run)
  assert.equal(db.execute(run), id)
  assert.match(db.run(id).prompt, /변경 사항 확인\s+메뉴/)
  assert.equal(db.apps('A', 'coding', 'recent').length, 1)
  assert.equal(db.apps('B', 'coding', 'recent').length, 0)
  db.execute({ type: 'project.tools', project: 'A', enabled: ['read'] })
  assert.deepEqual(db.codingTools('A'), ['read'])
  assert.equal(db.codingTools('B'), undefined)
})

test('board instances persist independently; stale edits, bad columns and removing a used app fail', (t) => {
  const { db, path } = setup(t)
  const create = () =>
    db.execute({ type: 'page.create', name: '결함 목록', app: 'qa', project: 'A', action: 'bugs' })
  const id = create(),
    other = create()
  const update = {
    type: 'page.item' as const,
    id,
    revision: db.page(id).revision,
    item: crypto.randomUUID(),
    title: '버튼',
    column: 0,
  }
  db.execute(update)
  assert.throws(() => db.execute(update))
  assert.throws(() => db.execute({ ...update, revision: db.page(id).revision, column: 2 }))
  assert.throws(() => db.execute({ type: 'app.remove', project: 'A', app: 'qa' }))
  assert.equal(db.page(other).items.length, 0)
  db.execute({ ...update, revision: db.page(id).revision, column: 1 })
  const next = new Workspace(path)
  try {
    assert.equal(next.page(id).items[0].column, 1)
    next.execute({ type: 'page.drop', id, item: update.item, revision: next.page(id).revision })
    for (const key of [id, other])
      next.execute({ type: 'page.remove', id: key, revision: next.page(key).revision })
    next.execute({ type: 'app.remove', project: 'A', app: 'qa' })
    assert.throws(() => next.page(id))
  } finally {
    next.close()
  }
})

test('page API requires Orbit client, never runs prompts on GET, offline host refuses app work', async (t) => {
  const { db, dir, a } = setup(t)
  const host = '127.0.0.1:47821'
  const api = createAPI(new Engine(db, dir), host, new EventTarget(), dir)
  const headers = { host, 'X-Orbit-Client': '1', 'Content-Type': 'application/json' }
  const post = (data: object) =>
    api.request('/api/commands', { method: 'POST', headers, body: JSON.stringify(data) })
  assert.equal((await api.request('/api/plugins', { headers: { host } })).status, 403)
  const catalog = await (await api.request('/api/plugins', { headers })).json()
  assert.equal(catalog.version, 1)
  assert.deepEqual(catalog.plugins, (await import('../shared/plugins.ts')).plugins)
  assert.equal((await api.request('/api/apps?project=A', { headers: { host } })).status, 403)
  assert.equal((await api.request('/api/apps?project=A&app=qa&action=run', { headers })).status, 409)
  assert.equal(
    (
      await post({
        type: 'app.run',
        app: 'qa',
        project: 'A',
        action: 'run',
        thread: a,
        request: crypto.randomUUID(),
      })
    ).status,
    409,
  )
  const { id } = await (
    await post({ type: 'page.create', project: 'A', app: 'qa', action: 'bugs', name: '오류' })
  ).json()
  assert.equal((await (await api.request('/api/pages/' + id, { headers })).json()).name, '오류')
  assert.equal(db.view('offline').runs.length, 0)
})

test('external agents run only fixed executables in the chosen project with host identity removed', (t) => {
  const { dir } = setup(t)
  const path = join(dir, 'codex')
  writeFileSync(path, '#!/bin/sh\n/bin/pwd\ntest -z "$ORBIT_SERVE_LOGIN" && test "$#" -eq 0\n', {
    mode: 0o700,
  })
  assert.equal(agentCatalog(dir).external.find((a) => a.id === 'codex')?.executable, path)
  const cwd = join(dir, 'A')
  const launch = (id: string) =>
    spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        'import {launchAgent} from "./server/coding-agents.ts";await launchAgent(process.argv[1],process.argv[2])',
        id,
        cwd,
      ],
      { encoding: 'utf8', env: { PATH: dir, ORBIT_SERVE_LOGIN: 'fixture' } },
    )
  const result = launch('codex')
  assert.equal(result.status, 0)
  assert.equal(result.stdout.trim(), cwd)
  assert.notEqual(launch('/bin/sh').status, 0)
})
