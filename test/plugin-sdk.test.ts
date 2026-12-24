import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { mkdtempSync, rmSync, mkdirSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import review from '../examples/review.orbit.json' with { type: 'json' }
import { appGuide, appProposal } from '../plugins/records/proposal.ts'
import { projectRows } from '../plugins/records/projection.ts'
import { Workspace } from '../workspace.ts'
import { createAPI } from '../server/api.ts'
import { Engine } from '../server/engine.ts'
import { command } from '../shared/model.ts'
import { starters, manifestFor, examples } from '../plugins/records/designer.ts'
import { definition, valueSchema, pluginPackage } from '../plugins/records/contract.ts'
import { asApp, digest, preview } from '../server/plugin-sdk.ts'

test('shared display blocks validate field conditions and cannot install custom styles or actions', () => {
  const candidate = (block: object) => ({
    ...review,
    view: { ...review.view, blocks: [...review.view.blocks, block] },
  })
  const pkg = pluginPackage.parse(candidate({ type: 'status', text: 'OK', tone: 'success' }))
  assert.equal(pkg.view?.blocks?.length, 6)
  assert.equal(pkg.agentEdit, false)
  for (const block of [
    { type: 'progress', label: 'A' },
    { type: 'progress', label: 'A', when: { field: 'checked', equals: 'true' } },
    { type: 'progress', label: 'A', when: { field: 'missing', equals: true } },
    { type: 'notice', text: 'B', tone: 'red' },
    { type: 'status', text: 'B', onClick: 'run' },
    { type: 'disclosure', label: 'C', text: 'D', html: '<script>' },
  ])
    assert.equal(pluginPackage.safeParse(candidate(block)).success, false)
})

test('designer starters produce valid, read-only packages and separate temporary rows', () => {
  for (const design of starters) {
    const pkg = pluginPackage.parse(manifestFor(design))
    const rows = examples(pkg.fields)
    assert.equal(rows.length, 3)
    assert.equal(new Set(rows.map((r) => r.id)).size, 3)
    for (const { id, ...values } of rows) {
      assert.ok(valueSchema(definition(pkg)).safeParse(values).success)
      assert.ok(!JSON.stringify(pkg).includes(String(id)))
    }
    assert.equal(pkg.agentEdit, false)
    assert.equal(pkg.view?.layout, design.layout)
    assert.equal(preview(pkg).digest, digest(pkg))
  }
})

test('designer removes invalid view dependencies when fields change', () => {
  const design = starters[1]
  const pkg = pluginPackage.parse(manifestFor({ ...design, group: 'category', columns: [design.columns[0]] }))
  assert.equal(pkg.view?.groupBy, undefined)
  assert.equal(pkg.view?.filterBy, undefined)
  assert.equal(pkg.view?.blocks, undefined)
  assert.equal(pkg.view?.layout, 'table')
  assert.equal(
    pluginPackage.safeParse(
      manifestFor({ ...design, columns: [{ key: 'a', type: 'choice', label: 'a', choices: 'a, a' }] }),
    ).success,
    false,
  )
})

test('table sorting keeps empty computed values last in both directions', () => {
  const fields = starters[1]
  const pkg = manifestFor(fields)
  const rows = [{ amount: null }, { amount: 12 }, { amount: -5 }]
  for (const direction of ['asc', 'desc'] as const) {
    const view = { ...pkg.view!, sort: { field: 'amount', direction } }
    assert.deepEqual(
      projectRows(pkg.fields, view, rows, '', '').groups[0].items.map((r) => r.amount),
      direction === 'asc' ? [-5, 12, null] : [12, -5, null],
    )
  }
  assert.equal(rows[0].amount, null)
})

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
const shortcut = { id: 'complete', label: 'Complete', field: 'done', value: true }
const view = {
  layout: 'cards' as const,
  title: 'title',
  details: ['count', 'done'],
  groupBy: 'result',
  filterBy: 'done',
  sort: { field: 'count', direction: 'desc' as const },
  search: true,
  actions: [shortcut, { id: 'accept', label: 'Accept', field: 'result', value: 'yes' }],
}
const next = pluginPackage.parse({ ...pkg, name: 'Next', agentEdit: true, version: 2, view })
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

test('Orbit app answers stay proposals, require scope and reject executable or privileged definitions', () => {
  const reply = (manifest: unknown) =>
    '미리보기\n\n```orbit-app\n' + JSON.stringify({ project: 'A', manifest }) + '\n```'
  assert.equal(appProposal(appGuide, null, true)?.draft.manifest.id, 'checks')
  assert.equal(appProposal(reply(pkg), null, true)?.message, '미리보기')
  assert.equal(appProposal(reply(pkg), 'A', false)?.draft.project, 'A')
  assert.equal(appProposal(reply(pkg), 'B', false), undefined)
  assert.equal(appProposal(reply(pkg), null, false), undefined)
  for (const override of [{ agentEdit: true }, { version: 2 }, { script: 'alert(1)' }, { fields: [] }]) {
    assert.equal(appProposal(reply({ ...pkg, ...override }), 'A', false), undefined)
  }
  assert.equal(appProposal(reply(pkg) + ' more', 'A', false), undefined)
  assert.equal(appProposal(reply(pkg) + '\n' + reply(pkg), 'A', false), undefined)
})
test('explicit installation creates the launch page atomically without samples or bot grants', (t) => {
  const { db } = setup(t)
  const approve = command.parse({ ...install(), createPage: true })
  assert.throws(() => db.execute({ ...install(), createPage: true, approve: '0'.repeat(64) }))
  assert.equal(db.view('pi').pages?.length, 0)
  const id = db.execute(approve)
  assert.equal(db.page(id).app, pkg.id)
  assert.equal(db.page(id).project, 'A')
  assert.deepEqual(db.page(id).items, [])
  assert.equal(db.pageAccess('A'), 'off')
  assert.throws(() => db.execute(approve))
  assert.throws(() => db.execute({ ...install({ ...pkg, version: 2 }, 1), createPage: true }))
  db.execute(install({ ...pkg, version: 2 }, 1))
  assert.equal(db.view('pi').pages?.length, 1)
})
test('project instructions stay scoped, survive unrelated edits and reach the next request', (t) => {
  const { db } = setup(t)
  const edit = { type: 'project.edit', id: 'A', group: null, packs: [] } as const
  db.execute(command.parse({ ...edit, instructions: 'Keep previews inside the project' }))
  db.execute(command.parse(edit))
  for (const project of ['A', 'B']) {
    const thread = db.execute({ type: 'staff.add', name: project, project, role: 'QA' })
    const id = db.execute({ type: 'message.send', thread, prompt: 'Preview', request: crypto.randomUUID() })
    assert.equal(db.run(id).context.includes('Keep previews inside the project'), project === 'A')
  }
})

test('record views validate field references, action names and fixed typed destinations', () => {
  for (const invalid of [
    { layout: 'script' },
    { title: 'missing' },
    { details: ['count', 'count'] },
    { details: ['title'] },
    { details: ['bad'] },
    { groupBy: 'count' },
    { filterBy: 'title' },
    { sort: { field: 'bad', direction: 'asc' } },
    { html: '<div>' },
    ...[
      { id: 'add' },
      { id: 'constructor' },
      { field: 'count' },
      { value: 'true' },
      { field: 'result', value: 'invalid' },
      { script: 'x' },
    ].map((change) => ({ actions: [{ ...shortcut, ...change }] })),
    { actions: [shortcut, shortcut] },
  ]) {
    assert.equal(
      pluginPackage.safeParse({ ...pkg, view: { ...view, ...invalid } }).success,
      false,
      JSON.stringify(invalid),
    )
  }
  const listed = preview(next).actions
  assert.deepEqual(
    listed.map((a) => a.operation),
    ['add', 'update', 'complete', 'accept'],
  )
  assert.equal(listed[2].access, 'edit')
  assert.equal(preview({ ...next, agentEdit: false }).actions[2].access, 'host')
  assert.notEqual(digest(next), digest({ ...next, view: { ...view, layout: 'list' } }))
})

test('search, flag filtering, grouping and stable numeric sorting leave stored rows intact', () => {
  const rows = [
    { ...input, id: 'a', count: 2 },
    { ...input, id: 'b', count: 11 },
    { ...input, id: 'c', count: 11, done: true },
    { ...input, id: 'd', result: 'no', title: 'Other' },
  ]
  const result = projectRows(pkg.fields, view, rows, '', '')
  assert.deepEqual(
    result.groups.map((g) => [g.label, g.items.map((row) => row.id)]),
    [
      ['yes', ['b', 'c', 'a']],
      ['no', ['d']],
    ],
  )
  assert.deepEqual(
    projectRows(pkg.fields, view, rows, '  TEST ', 'false').groups[0].items.map((row) => row.id),
    ['b', 'a'],
  )
  assert.equal(projectRows(pkg.fields, view, rows, 'other', 'true').count, 0)
  assert.deepEqual(
    rows.map((row) => row.id),
    ['a', 'b', 'c', 'd'],
  )
})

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
  assert.throws(() => db.execute(install({ ...pkg, version: 2, fields: pkg.fields.slice(1) }, 1)), /필드/)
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
  const saved = db.page(id)
  const quick = {
    ...add,
    task: 4,
    args: {
      id,
      revision: saved.revision,
      op: 'apply',
      operation: 'complete',
      input: { id: saved.items[0].id },
    },
  }
  assert.throws(
    () => edit.invoke({ ...quick, args: { ...quick.args, input: { ...quick.args.input, value: false } } }),
    /입력/,
  )
  assert.throws(
    () => edit.invoke({ ...quick, args: { ...quick.args, input: { id: crypto.randomUUID() } } }),
    /항목/,
  )
  const applied = edit.invoke(quick)
  assert.equal(edit.invoke(quick), applied)
  assert.throws(() => edit.invoke({ ...quick, task: 5 }), /변경/)
  assert.deepEqual(db.page(id).items[0], { ...saved.items[0], done: true })
  db.execute({
    type: 'plugin.restore',
    id: pkg.id,
    project: 'A',
    current: 2,
    version: 1,
    approve: digest(pkg),
  })
  assert.equal(db.page(id).items[0].done, true)
  assert.deepEqual(
    db.actions(id).actions.map((a) => a.operation),
    ['add', 'update'],
  )
  assert.throws(
    () => edit.invoke({ ...add, task: 3, args: { ...add.args, revision: db.page(id).revision } }),
    /실행/,
  )
})
