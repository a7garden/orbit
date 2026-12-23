import { test } from 'node:test'
import assert from 'node:assert/strict'
import { environment } from './product.ts'
import { digest } from '../server/plugin-sdk.ts'
import { pluginPackage } from '../plugins/records/contract.ts'
import { metric, matches } from '../plugins/records/values.ts'
const manifest = pluginPackage.parse({
  sdk: 1,
  id: 'studio',
  name: '출시 준비',
  version: 1,
  agentEdit: true,
  fields: [
    { key: 'title', label: '제목', type: 'text' },
    { key: 'units', label: '수량', type: 'number' },
    { key: 'days', label: '일수', type: 'number' },
    { key: 'done', label: '완료', type: 'flag' },
  ],
  view: {
    layout: 'cards',
    title: 'title',
    computed: [{ key: 'effort', label: '총 작업량', left: 'units', right: 'days', op: 'multiply' }],
    visibility: [{ field: 'days', when: { field: 'done', equals: false } }],
    actions: [
      {
        id: 'finish',
        label: '완료 처리',
        field: 'done',
        value: true,
        when: { field: 'done', equals: false },
      },
    ],
    blocks: [
      { type: 'text', text: '남은 작업을 확인하세요.', when: { field: 'done', equals: false } },
      {
        type: 'metric',
        op: 'sum',
        field: 'effort',
        label: '남은 작업량',
        when: { field: 'done', equals: false },
      },
      { type: 'form' },
      { type: 'collection' },
    ],
  },
  pages: [
    {
      id: 'notes',
      name: '검토',
      fields: [
        { key: 'summary', label: '메모', type: 'text' },
        { key: 'task', type: 'reference', target: 'entries', display: 'title', label: '연결할 작업' },
      ],
      view: { layout: 'list', title: 'summary' },
    },
  ],
})
const base = { title: 'A', units: 2, days: 4, done: false }
const install = (project = 'A', pkg = manifest, current = 0) => ({
  type: 'plugin.install',
  manifest: pkg,
  approve: digest(pkg),
  project,
  current,
})
const create = (action = 'entries', project = 'A') => ({
  type: 'page.create',
  project,
  app: manifest.id,
  action,
  name: action,
})
test('multiple page types, bounded calculations, conditional actions, protected same-app references', (t) => {
  const { db, run } = environment(t)
  for (const project of ['A', 'B']) run(install(project))
  const a = run(create()),
    b = run(create('entries', 'B')),
    notes = run(create('notes'))
  const apply = (id: string, input: unknown, operation = 'add') =>
    run({ type: 'page.apply', id, revision: db.page(id).revision, input, operation })
  apply(a, base)
  apply(b, base)
  const task = db.page(a).items[0].id
  assert.equal(db.page(a).items[0].effort, 8)
  assert.equal(metric(db.page(a).items, 'sum', 'effort'), 8)
  assert.throws(() => apply(a, { ...base, effort: 42 }), /입력/)
  assert.throws(() => apply(notes, { summary: 'X', task: db.page(b).items[0].id }), /연결/)
  apply(notes, { summary: 'X', task })
  assert.equal(db.page(notes).references!.task[0].page, a)
  assert.equal(db.page(notes).references!.task.length, 1)
  assert.throws(() => run({ type: 'page.remove', id: a, revision: db.page(a).revision }), /참조/)
  const when = manifest.view!.actions![0].when
  assert.ok(matches(db.page(a).items[0], when))
  apply(a, { id: task }, 'finish')
  assert.equal(matches(db.page(a).items[0], when), false)
  assert.throws(() => apply(a, { id: task }, 'finish'), /조건/)
  for (const change of [
    { blocks: [{ type: 'form' }] },
    { computed: [{ ...manifest.view!.computed![0], left: 'title' }] },
    { actions: [{ ...manifest.view!.actions![0], when: { field: 'done', equals: 'no' } }] },
  ])
    assert.equal(
      pluginPackage.safeParse({ ...manifest, view: { ...manifest.view, ...change } }).success,
      false,
    )
  assert.equal(
    pluginPackage.safeParse({ ...manifest, pages: [{ ...manifest.pages![0], id: 'entries' }] }).success,
    false,
  )
})
test('typed migration rewrites all pages atomically and refuses a lossy rollback', (t) => {
  const { db, run } = environment(t)
  run(install())
  const ids = [run(create()), run(create())]
  for (const id of ids)
    run({ type: 'page.apply', operation: 'add', id, revision: db.page(id).revision, input: base })
  const version = pluginPackage.parse({
    ...manifest,
    version: 2,
    fields: [
      ...manifest.fields.map((f) => (f.key === 'units' ? { ...f, key: 'qty' } : f)),
      { type: 'text', key: 'owner', label: 'Owner' },
    ],
    view: { ...manifest.view, computed: [{ ...manifest.view!.computed![0], left: 'qty' }] },
    migration: {
      from: 1,
      steps: [
        { action: 'entries', type: 'rename', field: 'units', to: 'qty' },
        { action: 'entries', type: 'add', field: 'owner', value: 'unassigned' },
      ],
    },
  })
  const restore = {
    type: 'plugin.restore',
    project: 'A',
    id: 'studio',
    version: 1,
    current: 2,
    approve: digest(manifest),
  }
  const before = db.page(ids[0])
  run(install('A', version, 1))
  assert.equal(db.page(ids[0]).items[0].qty, 2)
  assert.equal(db.page(ids[0]).items[0].owner, 'unassigned')
  assert.notEqual(db.page(ids[0]).revision, before.revision)
  run(restore)
  assert.deepEqual(db.page(ids[0]).items, before.items)
  run({ ...restore, version: 2, current: 1, approve: digest(version) })
  const last = db.page(ids[1])
  run({
    type: 'page.apply',
    id: last.id,
    revision: last.revision,
    operation: 'update',
    input: { id: last.items[0].id, values: { title: 'A', qty: 2, days: 4, done: true, owner: 'Someone' } },
  })
  const first = db.page(ids[0])
  assert.throws(() => run(restore), /변경된 데이터/)
  assert.deepEqual(db.page(ids[0]), first)
  assert.equal(db.plugins('A')[0].version, 2)
})
test('per-plugin grants cover listing, inspection, metadata and operations, and revoke existing bridges', (t) => {
  const { db, run, thread } = environment(t)
  run(install())
  const id = run(create())
  const session = 'pi:durable:' + crypto.randomUUID()
  db.bind(thread, session)
  run({ type: 'project.pageAccess', project: 'A', access: 'edit' })
  run({ type: 'message.send', thread, request: crypto.randomUUID(), prompt: 'Check' })
  const row = db.claim()!
  db.running(row.id)
  const connect = () => db.pageBridge(row, session, () => {})!
  const invoke = (bridge: ReturnType<typeof connect>, args: object, write = false) =>
    JSON.parse(
      bridge.invoke({ type: 'page-tool', tool: write ? 'orbit_update' : 'orbit_pages', task: 1, args }),
    )
  const change = (access: string, operations?: string[]) =>
    run({
      type: 'plugin.access',
      id: 'studio',
      project: 'A',
      access,
      operations,
      current: 1,
      revision: db.plugins('A')[0].revision,
    })
  const all = connect()
  change('off')
  assert.equal(
    invoke(all, {}).apps.some((p: { id: string }) => p.id === 'studio'),
    false,
  )
  assert.throws(() => invoke(all, { id }), /실행/)
  assert.throws(() => invoke(all, { app: 'studio', action: 'entries' }), /실행/)
  const denied = connect()
  change('edit', ['finish'])
  assert.throws(() => invoke(denied, { id }), /실행/)
  const limited = connect()
  assert.deepEqual(
    invoke(limited, { id, actions: true }).actions.map((o: { operation: string }) => o.operation),
    ['finish'],
  )
  assert.throws(
    () => invoke(limited, { op: 'rename', id, name: 'Denied', revision: db.page(id).revision }, true),
    /실행/,
  )
  assert.throws(
    () =>
      invoke(
        limited,
        { op: 'apply', id, revision: db.page(id).revision, operation: 'add', input: base },
        true,
      ),
    /실행/,
  )
  change('read')
  assert.deepEqual(invoke(limited, { id, actions: true }).actions, [])
})
