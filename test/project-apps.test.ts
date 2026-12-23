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
