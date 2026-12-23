import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { mkdtempSync, rmSync, mkdirSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Workspace } from '../workspace.ts'
import { createAPI } from '../server/api.ts'
import { Engine } from '../server/engine.ts'
import { command } from '../shared/model.ts'
import { pluginPackage } from '../plugins/records/contract.ts'
import { asApp, digest, preview } from '../server/plugin-sdk.ts'

const pkg = pluginPackage.parse({
  sdk: 1,
  id: 'check',
  version: 1,
  name: 'Checks',
  agentEdit: false,
  fields: [
    { key: 'title', label: 'Title', type: 'text' },
    { key: 'count', label: 'Count', type: 'number' },
    { key: 'done', label: 'Done', type: 'flag' },
    { key: 'result', label: 'Result', type: 'choice', options: ['yes', 'no'] },
  ],
})
const input = { title: 'Test', count: 1, done: false, result: 'yes' }
const next = { ...pkg, name: 'Next', agentEdit: true, version: 2 }
const install = (manifest = pkg, current = 0) => ({
  type: 'plugin.install' as const,
  manifest,
  current,
  project: 'A',
  approve: digest(manifest),
})
function setup(t: TestContext) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'orbit-sdk-')))
  const path = join(dir, 'test.sqlite')
  const db = new Workspace(path)
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  for (const id of ['A', 'B']) {
    const folder = join(dir, id)
    mkdirSync(folder)
    db.execute({ type: 'project.add', id, folder, group: null, packs: [] })
  }
  const create = () =>
    db.execute({ type: 'page.create', project: 'A', app: pkg.id, action: 'entries', name: 'Test' })
  return { db, dir, path, create }
}

test('SDK preview validates a bounded data-only package without touching the project', async (t) => {
  const { db, dir } = setup(t)
  for (const bad of [
    { sdk: 2 },
    { entry: 'src.js' },
    { html: '<script>' },
    { permissions: ['bash'] },
    { agentEdit: 'true' },
    { fields: [] },
    { fields: [pkg.fields[0], pkg.fields[0]] },
    ...['id', 'constructor', '__proto__'].map((key) => ({ fields: [{ ...pkg.fields[0], key }] })),
  ]) {
    assert.equal(pluginPackage.safeParse({ ...pkg, ...bad }).success, false)
  }
  const host = '127.0.0.1:47821'
  const api = createAPI(new Engine(db, dir), host, new EventTarget(), dir)
  const post = (data: unknown) =>
    api.request('/api/plugins/preview', {
      method: 'POST',
      headers: { host, 'X-Orbit-Client': '1', 'content-type': 'application/json' },
      body: JSON.stringify(data),
    })
  assert.equal((await post({ ...pkg, entry: 'evil' })).status, 400)
  assert.deepEqual(await (await post(pkg)).json(), preview(pkg))
  assert.equal(preview(pkg, input).items[0].count, 1)
  assert.throws(() => preview(pkg, { ...input, result: 'bad' }))
  assert.throws(() => preview(pkg, { ...input, extra: 'invalid' }))
  assert.deepEqual(db.plugins('A'), [])
  assert.equal(db.view('pi').pages!.length, 0)
  assert.throws(() => db.execute({ ...install(), approve: digest(next) }), /검토/)
  assert.throws(() => db.execute({ type: 'app.install', project: 'A', manifest: asApp(pkg) }), /플러그인/)
  assert.throws(() => db.execute(install({ ...pkg, id: 'boards' })), /내장/)
  assert.equal(command.safeParse({ ...install(), approve: undefined }).success, false)
})

test('SDK revisions survive restart, disable and rollback; incompatible upgrades and name collisions fail atomically', (t) => {
  const { db, path, create } = setup(t)
  db.execute(install())
  const id = create()
  assert.deepEqual(db.plugins('B'), [])
  assert.throws(() => db.inspect('B', pkg.id, 'entries'))
  const revision = db.page(id).revision
  db.execute({ type: 'page.apply', id, revision, operation: 'add', input })
  const page = db.page(id)
  assert.equal(page.items[0].title, 'Test')
  assert.throws(() => db.execute(install({ ...next, fields: pkg.fields.slice(1) }, 1)), /필드/)
  assert.equal(db.page(id).revision, page.revision)
  assert.throws(() => db.execute(install(next)), /버전/)
  db.execute(install(next, 1))
  assert.throws(
    () => db.execute({ type: 'page.apply', id, revision: page.revision, operation: 'add', input }),
    /변경/,
  )
  db.execute({ type: 'plugin.disable', project: 'A', id: pkg.id, current: 2 })
  assert.equal(db.plugins('A')[0].enabled, false)
  assert.equal(db.view('pi').pages!.length, 0)
  assert.throws(() => db.page(id))
  assert.throws(() => create())
  assert.throws(() => db.execute({ type: 'app.remove', project: 'A', app: pkg.id }), /사용/)
  assert.throws(
    () =>
      db.execute({
        type: 'app.install',
        project: 'A',
        manifest: { ...asApp(pkg), actions: [{ kind: 'threads', id: 'a', name: 'a' }] },
      }),
    /등록/,
  )
  const reopened = new Workspace(path)
  try {
    const restore = {
      type: 'plugin.restore' as const,
      project: 'A',
      id: pkg.id,
      current: 2,
      version: 1,
      approve: digest(pkg),
    }
    assert.throws(() => reopened.execute({ ...restore, approve: digest(next) }), /검토/)
    reopened.execute(restore)
    assert.deepEqual(reopened.page(id).items, page.items)
    assert.equal(reopened.plugins('A')[0].version, 1)
    assert.throws(() => reopened.execute(install(next, 1)), /버전/)
    reopened.execute({ ...restore, current: 1, version: 2, approve: digest(next) })
    assert.equal(reopened.plugins('A')[0].versions.length, 2)
    reopened.execute({ type: 'page.remove', id, revision: reopened.page(id).revision })
    reopened.execute({ type: 'app.remove', project: 'A', app: pkg.id })
    reopened.execute(install())
    assert.equal(reopened.plugins('A')[0].versions.length, 1)
  } finally {
    reopened.close()
  }
})

test('SDK grants are scoped to a run, version, and project; malformed edits and replay are safe', (t) => {
  const { db, create } = setup(t)
  db.execute(install())
  const id = create()
  const thread = db.execute({ type: 'project.session', project: 'A', name: 'Test' })
  const session = 'pi:durable:' + crypto.randomUUID()
  db.bind(thread, session)
  db.execute({ type: 'project.pageAccess', project: 'A', access: 'edit' })
  db.execute({ type: 'message.send', thread, request: crypto.randomUUID(), prompt: 'Test' })
  const run = db.claim()!
  db.running(run.id)
  const connect = () => db.pageBridge(run, session, () => {})!
  const read = connect()
  const actions = { type: 'page-tool', task: 1, tool: 'orbit_pages', args: { id, actions: true } } as const
  assert.deepEqual(JSON.parse(read.invoke(actions)).actions, [])
  db.execute(install(next, 1))
  const add = {
    type: 'page-tool',
    task: 2,
    tool: 'orbit_update',
    args: { id, revision: db.page(id).revision, op: 'apply', operation: 'add', input },
  } as const
  assert.throws(() => read.invoke(add), /실행/)
  assert.deepEqual(JSON.parse(read.invoke(actions)).actions, [])
  const edit = connect()
  assert.equal(JSON.parse(edit.invoke(actions)).actions[0].input.properties.result.enum[0], 'yes')
  assert.throws(() => edit.invoke({ ...add, args: { ...add.args, input: { ...input, count: '2' } } }), /입력/)
  const receipt = edit.invoke(add)
  assert.equal(edit.invoke(add), receipt)
  assert.equal(db.page(id).items.length, 1)
  db.execute({
    type: 'plugin.restore',
    id: pkg.id,
    project: 'A',
    current: 2,
    version: 1,
    approve: digest(pkg),
  })
  assert.throws(
    () => edit.invoke({ ...add, task: 3, args: { ...add.args, revision: db.page(id).revision } }),
    /실행/,
  )
})
