import { strict as assert } from 'node:assert'
import { test, type TestContext } from 'node:test'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { Workspace } from '../workspace.ts'
import { command } from '../shared/model.ts'
import { builtins } from '../server/thing-host.ts'
import { installExtension } from '../server/extensions.ts'
import { createAPI } from '../server/api.ts'
import { Engine } from '../server/engine.ts'
import { fetchPackage, fetchChannel, packageURL } from '../server/app-sources.ts'

function setup(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'orbit-canvas-'))
  const path = join(root, 'state.sqlite')
  const db = new Workspace(path)
  t.after(() => {
    db.close()
    rmSync(root, { recursive: true, force: true })
  })
  for (const id of ['A', 'B']) {
    const folder = join(root, id)
    mkdirSync(folder)
    db.execute({ type: 'project.add', id, folder, group: null, packs: [] })
  }
  const thread = db.execute({ type: 'project.session', project: 'A', name: 'Design' })
  const session = 'pi:durable:' + crypto.randomUUID()
  db.bind(thread, session)
  db.execute({ type: 'message.send', thread, request: crypto.randomUUID(), prompt: 'Build' })
  const run = db.claim()!
  db.running(run.id)
  const bridge = () => db.pageBridge(run, session, () => {})!
  const access = (access: 'read' | 'edit' | 'off') =>
    db.execute({ type: 'project.pageAccess', project: 'A', access })
  return { db, path, root, bridge, access }
}
const project = 'A'
const name = 'Tracker'
const html = '<button>Start</button>'
test('removal, catalog retirement and destructive purge are independent and preserve unrelated copies', (t) => {
  const { db, path } = setup(t)
  const release = db.execute({ type: 'studio.publish', project, name, html })
  const copy = db.execute({ type: 'studio.publish', project, name, html, parent: release, copy: true })
  const page = db.execute({ type: 'studio.open', project, name, release })
  const other = db.execute({ type: 'studio.open', project: 'B', name, release })
  db.execute({
    type: 'page.apply',
    id: page,
    revision: db.page(page).revision,
    operation: 'save',
    input: { n: 7 },
  })
  const trash = (id: string) => {
    db.execute({ type: 'page.remove', id, revision: db.page(id).revision })
    const r = db.view('preview').trash!.find((r) => r.id === id)!
    return { id, revision: r.revision }
  }
  const first = trash(page)
  db.execute({ type: 'studio.archive', project, release })
  const token = db.library('B').archived[0].token
  assert.equal(db.page(other).name, name)
  const purge = { type: 'studio.purge', project, token, release } as const
  assert.throws(() => db.execute(purge))
  db.execute({ type: 'studio.restore', project, token, release })
  assert.deepEqual(db.library(project).archived, [])
  db.execute({ type: 'trash.restore', ...first })
  assert.deepEqual(db.page(page).items, [{ n: 7 }])
  assert.throws(() => db.execute({ type: 'trash.purge', ...first }))
  db.execute({ type: 'trash.purge', ...trash(page) })
  const last = trash(other)
  db.execute({ type: 'studio.archive', project, release })
  const next = db.library(project).archived[0].token
  assert.throws(() => db.execute({ ...purge, token: next }), /휴지통/)
  db.execute({ type: 'trash.purge', ...last })
  assert.throws(() => db.execute(purge))
  db.execute({ ...purge, token: next })
  const fresh = new Workspace(path)
  try {
    assert.throws(() => fresh.design(release))
    assert.equal(fresh.design(copy).html, html)
    const provided = fresh.library(project).releases.find((r) => r.app === 'boards')!
    fresh.execute({ type: 'studio.archive', project, release: provided.id })
    assert.throws(
      () =>
        fresh.execute({ ...purge, release: provided.id, token: fresh.library(project).archived[0].token }),
      /제공 앱/,
    )
  } finally {
    fresh.close()
  }
})
test('a reviewed remote update is a new version, not an implicit switch, and package hooks never run', async (t) => {
  const { db } = setup(t)
  const source = 'github:studio/sample#main'
  assert.equal(packageURL(source), 'https://raw.githubusercontent.com/studio/sample/main/orbit.json')
  assert.equal(
    packageURL('npm:@studio/tracker@2.3.1'),
    'https://cdn.jsdelivr.net/npm/@studio/tracker@2.3.1/orbit.json',
  )
  for (const bad of [
    'https://localhost/',
    'github:org/../config',
    'npm:../private',
    'npm:x?token=1',
    'npm:@org/p@next',
  ])
    assert.throws(() => packageURL(bad))
  const raw = { sdk: 'orbit-app/1', name, html, dependencies: ['chart.js@4.4.3/dist/chart.umd.js'] }
  const mock = (value: unknown) => async (_url: unknown, init?: RequestInit) => {
    assert.equal(init?.redirect, 'error')
    return Response.json(value)
  }
  const catalog = await fetchChannel(
    source,
    mock({ sdk: 'orbit-catalog/1', name: 'Example', apps: [{ source, name, description: 'Example app' }] }),
  )
  db.execute({ type: 'studio.channel', project, source, catalog })
  assert.deepEqual(db.library('B').channels[source], catalog)
  assert.throws(() => db.design(source))
  await assert.rejects(
    fetchChannel(source, mock({ ...catalog, apps: [{ ...catalog.apps[0], source: 'http://private' }] })),
  )
  db.execute({ type: 'studio.channel', project, source, catalog: null })
  assert.deepEqual(db.library('B').channels, {})
  await assert.rejects(fetchPackage(source, mock({ ...raw, postinstall: 'exit 1' })))
  await assert.rejects(fetchPackage(source, mock({ ...raw, dependencies: ['../foo.js'] })))
  const remote = await fetchPackage(source, mock(raw))
  const review = (parent?: string, bundle = remote.bundle) =>
    db.execute({ type: 'studio.import', source, project, parent, bundle })
  const approve = (draft: string) => {
    const d = db.library(project).drafts.find((r) => r.id === draft)!
    return db.execute({
      type: 'studio.publish',
      project,
      name: d.name,
      html: d.html,
      dependencies: d.dependencies,
      draft,
      parent: d.parent ?? undefined,
    })
  }
  const release = approve(review())
  assert.equal(db.library(project).sources[source].version, remote.version)
  assert.deepEqual(db.design(release).origins, ['https://cdn.jsdelivr.net'])
  const id = db.execute({ type: 'studio.open', project, name, release })
  db.execute({
    type: 'page.apply',
    id,
    revision: db.page(id).revision,
    operation: 'save',
    input: { count: 4 },
  })
  const next = { ...remote.bundle, html: '<p>Next</p>' }
  const a = review(release, next),
    b = review(release, next)
  const update = approve(a)
  assert.throws(() => approve(b), /최신/)
  assert.equal(db.library(project).bindings[id], release)
  db.execute({ type: 'studio.bind', project, page: id, release: update, previous: release })
  assert.deepEqual(db.page(id).items, [{ count: 4 }])
  db.execute({ type: 'studio.bind', project, page: id, release, previous: update })
  assert.equal(db.design(release).html, html)
})
test('row storage is isolated, paginated, revision checked, and preserved across versions and restart', (t) => {
  const { db, path } = setup(t)
  const release = db.execute({ type: 'studio.publish', project, name, html })
  const id = db.execute({ type: 'studio.open', project, name, release })
  const other = db.execute({ type: 'studio.open', project: 'B', name, release })
  const rows = (
    query: import('zod').infer<typeof import('../plugins/studio/contract.ts').rowQuery>,
    page = id,
    version = release,
    host = db,
  ) =>
    JSON.parse(
      host.execute({
        type: 'studio.rows',
        table: 'ledger',
        id: page,
        release: version,
        revision: host.page(page).revision,
        query,
      }),
    ).value
  const revision = db.page(id).revision
  const a = rows({ op: 'insert', values: { name: 'Lunch', amount: 8, paid: true } })
  assert.throws(() =>
    db.execute({
      type: 'studio.rows',
      table: 'ledger',
      id,
      release,
      revision,
      query: { op: 'remove', id: a.id },
    }),
  )
  const b = rows({ op: 'insert', values: { name: 'Drink', amount: 3, paid: true } })
  const after = db.page(id).revision
  const result = rows({ op: 'list', where: { paid: true }, order: 'amount', sum: 'amount', limit: 1 })
  assert.deepEqual(result, { count: 2, sum: 11, rows: [{ name: 'Drink', amount: 3, paid: true, id: b.id }] })
  rows({ op: 'update', id: b.id, values: { amount: 3 } })
  assert.equal(after, db.page(id).revision)
  assert.equal(rows({ op: 'list' }, other).count, 0)
  assert.throws(() => rows({ op: 'remove', id: b.id }, other))
  rows({ op: 'update', id: a.id, values: { amount: 12 } })
  assert.equal(rows({ op: 'list', search: 'LUNCH', sum: 'amount' }).sum, 12)
  rows({ op: 'remove', id: b.id })
  const next = db.execute({ type: 'studio.publish', parent: release, project, name, html })
  db.execute({ type: 'studio.bind', project, page: id, release: next, previous: release })
  assert.throws(() => rows({ op: 'list' }))
  const fresh = new Workspace(path)
  try {
    assert.equal(rows({ op: 'list', sum: 'amount' }, id, next, fresh).sum, 12)
  } finally {
    fresh.close()
  }
})
test('approved event workers receive metadata once and stop when their release changes', (t) => {
  const { db, access, bridge } = setup(t)
  const methods = [
    {
      id: 'record',
      description: 'count',
      background: true,
      body: 'store.n=(store.n??0)+1;store.topic=input.event.topic',
    },
    { id: 'read', description: 'read', body: 'return store', agent: true },
  ]
  const release = db.execute({ type: 'studio.publish', project, name, html, methods })
  const page = db.execute({ type: 'studio.open', project, name, release })
  assert.equal(db.library(project).workers[0].method, 'record')
  const effect = { type: 'plugin', page, method: 'record', release } as const
  const rule = { name: 'Count changes', topic: 'page.changed', effect } as const
  const add = { type: 'rule.add', project, rule, request: crypto.randomUUID() } as const
  assert.throws(() => db.execute({ ...add, project: 'B' }))
  assert.throws(() => db.execute({ ...add, rule: { ...rule, effect: { ...effect, method: 'read' } } }))
  db.execute(add)
  const id = db.execute({ type: 'studio.open', project, name, release })
  const save = () =>
    db.execute({ type: 'page.apply', operation: 'save', revision: db.page(id).revision, input: { n: 2 }, id })
  const read = (r: string) =>
    JSON.parse(
      db.execute({
        type: 'studio.invoke',
        input: null,
        method: 'read',
        id: page,
        revision: db.page(page).revision,
        release: r,
      }),
    ).value
  const revision = db.page(id).revision
  db.execute({ type: 'studio.invoke', id, method: 'read', input: null, release, revision })
  db.execute({ type: 'page.apply', id, operation: 'plugin-read', input: null, revision })
  access('edit')
  bridge().invoke({
    type: 'page-tool',
    tool: 'orbit_update',
    task: 55,
    args: { op: 'apply', id, operation: 'plugin-read', input: null, revision },
  })
  assert.equal(db.page(id).revision, revision)
  assert.deepEqual(read(release), {})
  save()
  assert.deepEqual(read(release), { n: 1, topic: 'page.changed' })
  const next = db.execute({ type: 'studio.publish', project, parent: release, name, html, methods })
  db.execute({ type: 'studio.bind', project, page, release: next, previous: release })
  save()
  assert.deepEqual(read(next), { n: 1, topic: 'page.changed' })
})
test('live peers and device errors stay scoped to one active binding, and disconnect cleans up', async (t) => {
  const { db, bridge, access } = setup(t)
  const release = db.execute({ type: 'studio.publish', project, name, html })
  const target = db.execute({ type: 'studio.open', project, name, release })
  const other = db.execute({ type: 'studio.open', project, name, release })
  const controller = new AbortController()
  const a = { type: 'watch', project, release, target, frame: crypto.randomUUID() } as const
  const b = { ...a, frame: crypto.randomUUID() }
  const stream = db.appLive(a, controller.signal)!.getReader()
  const read = async () => JSON.parse(new TextDecoder().decode((await stream.read()).value))
  assert.equal((await read()).length, 1)
  const second = db.appLive(b, controller.signal)!.getReader()
  assert.equal((await read()).length, 2)
  db.appLive({ ...b, type: 'set', value: { x: 2 } }, controller.signal)
  assert.deepEqual((await read())[1].value, { x: 2 })
  assert.throws(() => db.appLive({ ...b, target: other, type: 'set', value: 1 }, controller.signal))
  assert.throws(() => db.appLive({ ...b, type: 'set', value: 'x'.repeat(5000) }, controller.signal))
  db.appLive({ ...a, type: 'error', value: 'runtime failed' }, controller.signal)
  access('read')
  const source = (id: string) =>
    JSON.parse(bridge().invoke({ type: 'page-tool', task: 1, tool: 'orbit_pages', args: { source: id } }))
  assert.deepEqual(source(target).runtimeErrors, ['runtime failed'])
  assert.deepEqual(source(other).runtimeErrors, [])
  await second.cancel()
  assert.equal((await read()).length, 1)
  controller.abort()
  assert.equal((await stream.read()).done, true)
})
test('project-local installation applies only the reviewed plan and survives restart', (t) => {
  const { db, path } = setup(t)
  const release = db.execute({ type: 'studio.publish', project, name, html })
  const source = db.execute({ type: 'studio.open', project, name, release })
  db.execute({
    type: 'page.apply',
    id: source,
    revision: db.page(source).revision,
    operation: 'save',
    input: { private: 'never-copy-this' },
  })
  const target = 'B'
  const thread = db.execute({ type: 'project.session', project: target, name: 'Installer' })
  function propose(result: unknown) {
    const request = crypto.randomUUID()
    db.execute({
      type: 'studio.generate',
      project: target,
      parent: release,
      adapt: true,
      thread,
      prompt: 'Prepare app',
      request,
      screen: true,
    })
    const claimed = db.claim()!
    assert.equal(claimed.id, request)
    assert.match(claimed.context, /Install Studio/)
    assert.doesNotMatch(claimed.context, /never-copy-this/)
    db.running(request)
    db.finish(request, 'done', JSON.stringify(result))
    return request
  }
  propose({ html: 'invalid', settings: {} })
  assert.ok(db.library(target).request?.error)
  assert.deepEqual(db.library(target).plans, [])
  const spec = {
    html: '<p>Daylight</p>',
    summary: 'count in days',
    settings: { unit: 'day' },
    initial: { count: 3 },
  }
  const plan = propose(spec)
  assert.equal(db.library(target).plans[0].id, plan)
  assert.deepEqual(db.library(project).plans, [])
  assert.throws(() => db.execute({ type: 'studio.install', project, plan }))
  const id = db.execute({ type: 'studio.install', project: target, plan })
  assert.throws(() => db.execute({ type: 'studio.install', project: target, plan }))
  const reopened = new Workspace(path)
  try {
    assert.deepEqual(reopened.library(target, id).setup, spec)
    assert.deepEqual(reopened.page(id).items, [{ count: 3 }])
    assert.deepEqual(reopened.page(source).items, [{ private: 'never-copy-this' }])
    assert.equal(reopened.design(release).html, html)
    assert.equal(reopened.library(project, source).setup, undefined)
    const next = reopened.execute({
      type: 'studio.publish',
      project: target,
      parent: release,
      name,
      html: '<p>New version</p>',
    })
    reopened.execute({ type: 'studio.bind', project: target, page: id, release: next, previous: release })
    assert.deepEqual(reopened.library(target, id).setup?.settings, spec.settings)
    assert.equal(reopened.library(target, id).setup?.html, undefined)
    reopened.execute({ type: 'studio.bind', project: target, page: id, release, previous: next })
    assert.equal(reopened.library(target, id).setup?.html, spec.html)
    assert.deepEqual(
      Object.values(reopened.library(project).used).find((v) => v.length === 2),
      ['A', 'B'],
    )
  } finally {
    reopened.close()
  }
})
test('external origins are opt-in per binding; only declared HTTPS origins reach CSP', async (t) => {
  const { db, root } = setup(t)
  const origin = 'https://cdn.example.com'
  const draft = { type: 'studio.publish', name, project, html, origins: [origin] } as const
  for (const value of [
    'http://example.com',
    'https://*.example.org',
    'https://127.0.0.1',
    'https://local.lan',
    'https://user@bad.org',
    'https://example.org; script-src *',
    'https://example.org/api',
  ])
    assert.equal(command.safeParse({ ...draft, origins: [value] }).success, false)
  const release = db.execute({ ...draft, origins: [origin] })
  const page = db.execute({ type: 'studio.open', project, name, release })
  const host = '127.0.0.1:47821'
  const api = createAPI(new Engine(db, root), host, new EventTarget(), root)
  async function policy(target = page) {
    const r = await api.request(
      '/widget-frame?project=A&target=' + target + '&release=' + release + '&access=https://fake.example.org',
      { headers: { host } },
    )
    return r.headers.get('Content-Security-Policy')!
  }
  assert.match(await policy(), /connect-src 'none'/)
  const grant = { type: 'studio.network', page, project, release, origin, allow: true } as const
  assert.throws(() => db.execute({ ...grant, origin: 'https://example.org' }))
  db.execute(grant)
  assert.match(await policy(), /connect-src https:\/\/cdn\.example\.com;/)
  assert.doesNotMatch(await policy(), /fake|unsafe-eval|allow-same-origin/)
  assert.match(await policy('home'), /connect-src 'none'/)
  db.execute({ ...grant, allow: false })
  assert.match(await policy(), /connect-src 'none'/)
})
test('generated server plugins: private persistent store, VM limits, scoped agent actions and replay', (t) => {
  const { db, bridge, access, path } = setup(t)
  const methods = [
    {
      id: 'count',
      agent: true,
      description: 'Count',
      body: 'store.n=(store.n||0)+input.n; return [store.n,typeof process,typeof fetch,typeof require]',
    },
    { id: 'private', description: 'Owner', body: 'return store.n' },
    { id: 'loop', description: 'Timeout', body: 'store.n=999;while(true){}' },
  ]
  const draft = db.execute({
    type: 'studio.import',
    project,
    bundle: { sdk: 'orbit-app/1', name, html, methods },
  })
  assert.deepEqual(db.library(project).drafts.find((d) => d.id === draft)?.methods, methods)
  const release = db.execute({ type: 'studio.publish', project, name, html, draft, methods })
  const id = db.execute({ type: 'studio.open', project, name, release })
  const other = db.execute({ type: 'studio.open', project: 'B', name, release })
  const invoke = (id: string, method: string) =>
    JSON.parse(
      db.execute({
        type: 'studio.invoke',
        id,
        release,
        method,
        input: { n: 3 },
        revision: db.page(id).revision,
      }),
    ).value
  assert.equal(invoke(id, 'count')[0], 3)
  assert.equal(invoke(other, 'private'), null)
  const first = db.page(id).revision
  assert.throws(() => invoke(id, 'loop'))
  assert.equal(first, db.page(id).revision)
  access('edit')
  const b = bridge()
  const offered = JSON.parse(
    b.invoke({ type: 'page-tool', tool: 'orbit_pages', task: 1, args: { id, actions: true } }),
  )
  assert.match(JSON.stringify(offered), /plugin-count/)
  assert.doesNotMatch(JSON.stringify(offered), /plugin-private/)
  const args = { op: 'apply', id, revision: first, operation: 'plugin-count', input: { n: 2 } }
  const call = { type: 'page-tool', tool: 'orbit_update', task: 2, args } as const
  assert.throws(() => b.invoke({ ...call, args: { ...args, id: other, revision: db.page(other).revision } }))
  assert.throws(() => b.invoke({ ...call, args: { ...args, operation: 'plugin-private' } }))
  const response = b.invoke(call)
  assert.deepEqual(JSON.parse(response).value, [5, 'undefined', 'undefined', 'undefined'])
  assert.equal(b.invoke(call), response)
  assert.throws(() => b.invoke({ ...call, task: 3 }))
  access('read')
  assert.throws(() => b.invoke({ ...call, task: 4, args: { ...args, revision: db.page(id).revision } }))
  const fresh = new Workspace(path)
  try {
    assert.equal(
      JSON.parse(
        fresh.execute({
          type: 'studio.invoke',
          id,
          release,
          method: 'private',
          input: {},
          revision: fresh.page(id).revision,
        }),
      ).value,
      5,
    )
  } finally {
    fresh.close()
  }
})
test('provided and authored apps share editable releases, page creation, scoped state and versions', (t) => {
  const { db, access, bridge, path } = setup(t)
  const base = db.library(project).releases.find((d) => d.app === 'boards')!
  assert.equal(base.action, 'tasks')
  const page = db.execute({ type: 'page.create', project, app: base.app, action: base.action, name })
  assert.equal(db.library(project).bindings[page], base.id)
  access('read')
  const source = JSON.parse(
    bridge().invoke({ type: 'page-tool', task: 8, tool: 'orbit_pages', args: { source: page } }),
  )
  assert.equal(source.id, base.id)
  const release = db.execute({
    type: 'studio.publish',
    project,
    name,
    html: source.html + '<!-- edited -->',
    parent: base.id,
  })
  const entry = db.library('B').releases.find((d) => d.id === release)!
  assert.notEqual(entry.app, base.app)
  assert.equal(db.search('B', name, 0).apps.find((a) => a.id === entry.app)?.actions[0].kind, 'board')
  const other = db.execute({ type: 'page.create', project: 'B', app: entry.app, action: entry.action, name })
  assert.equal(db.library('B').bindings[other], release)
  const save = {
    type: 'studio.save',
    project: 'B',
    page: other,
    release,
    revision: null,
    value: { layout: 'tree' },
  } as const
  db.execute(save)
  assert.throws(() => db.execute(save))
  assert.throws(() => db.execute({ ...save, project: 'A' }))
  assert.deepEqual(db.library('B', other).local.value, { layout: 'tree' })
  assert.deepEqual(db.library(project, page).local.value, {})
  db.execute({
    type: 'page.apply',
    id: other,
    revision: db.page(other).revision,
    operation: 'add',
    input: { title: 'A', column: 0 },
  })
  const next = db.execute({ type: 'studio.publish', project, name, html, parent: release })
  const reopened = new Workspace(path)
  try {
    assert.equal(reopened.library('B').bindings[other], release)
    const fresh = reopened.execute({
      type: 'page.create',
      project,
      app: entry.app,
      action: entry.action,
      name,
    })
    assert.equal(reopened.library(project).bindings[fresh], next)
    assert.equal(reopened.page(other).items[0].title, 'A')
    assert.deepEqual(reopened.page(fresh).items, [])
    assert.equal(reopened.library(project).bindings[page], base.id)
  } finally {
    reopened.close()
  }
})
test('frame is isolated and cannot read host data directly', async (t) => {
  const { db, root } = setup(t)
  const host = '127.0.0.1:47821'
  const api = createAPI(new Engine(db, root), host, new EventTarget(), root)
  assert.equal((await api.request('/api/studio?project=A', { headers: { host } })).status, 403)
  const response = await api.request('/widget-frame', { headers: { host } })
  assert.equal(response.status, 200)
  const policy = response.headers.get('Content-Security-Policy')!
  assert.match(policy, /sandbox allow-scripts;/)
  assert.doesNotMatch(policy, /allow-same-origin/)
  assert.match(policy, /connect-src 'none'/)
  const access = await api.request('/api/studio?project=A', {
    headers: { host, origin: 'null', 'X-Orbit-Client': '1' },
  })
  assert.equal(access.status, 403)
})
test('design proposal needs approval, is private and idempotent, and cannot load a server plugin', (t) => {
  const { db, bridge, access } = setup(t)
  const call = {
    type: 'page-tool',
    task: 1,
    tool: 'orbit_update',
    args: { op: 'design', name, html },
  } as const
  access('read')
  assert.throws(() => bridge().invoke(call), /권한/)
  access('edit')
  const editor = bridge()
  const result = editor.invoke(call)
  assert.equal(editor.invoke(call), result)
  assert.equal(db.library(project).drafts.length, 1)
  assert.deepEqual(db.library('B').drafts, [])
  const { draft } = JSON.parse(result)
  assert.throws(() => db.design(draft))
  assert.throws(() => db.execute({ type: 'studio.publish', project: 'B', draft, name, html }))
  assert.ok(!db.library(project).releases.some((d) => d.name === name))
  assert.throws(() => editor.invoke({ ...call, task: 2, args: { ...call.args, folder: '/tmp' } }))
  const release = db.execute({ type: 'studio.publish', project, draft, name, html })
  assert.equal(db.library(project).drafts.length, 0)
  const id = db.execute({ type: 'studio.open', project, release, name })
  const query = { type: 'page-tool', task: 3, tool: 'orbit_pages', args: { source: id } } as const
  assert.equal(JSON.parse(editor.invoke(query)).html, html)
  const save = {
    ...call,
    task: 4,
    args: { op: 'apply', id, revision: db.page(id).revision, operation: 'save', input: { count: 42 } },
  }
  editor.invoke(save)
  assert.deepEqual(db.page(id).items, [{ count: 42 }])
  access('off')
  assert.throws(() => editor.invoke(query), /권한/)
  assert.equal(
    command.safeParse({ type: 'studio.publish', project, name, html: 'a'.repeat(65537) }).success,
    false,
  )
})
test('reuse, switch, restore, and reopen keep page data separate and reject stale bindings and writes', (t) => {
  const { db, path } = setup(t)
  const first = db.execute({ type: 'studio.publish', project, name, html })
  const second = db.execute({ type: 'studio.publish', project, name, html: html + '!', parent: first })
  const id = db.execute({ type: 'studio.open', project, release: first, name })
  const other = db.execute({ type: 'studio.open', project: 'B', release: first, name })
  const save = {
    type: 'page.apply',
    id,
    revision: db.page(id).revision,
    operation: 'save',
    input: { value: [1, 2] },
  } as const
  db.execute({ ...save, input: { value: [1, 2] } })
  assert.throws(() => db.execute({ ...save, input: { value: 3 } }))
  assert.throws(() =>
    db.execute({ ...save, revision: db.page(id).revision, input: { value: 'x'.repeat(131072) } }),
  )
  const bind = { type: 'studio.bind', project, page: id, previous: first, release: second } as const
  assert.throws(() => db.execute({ ...bind, page: other }))
  db.execute(bind)
  assert.throws(() => db.execute(bind))
  db.execute({ ...bind, previous: second, release: first })
  db.execute({ ...bind, page: undefined, previous: null })
  const reopened = new Workspace(path)
  try {
    assert.equal(reopened.library(project).bindings.home, second)
    assert.equal(reopened.library('B').bindings.home, undefined)
    assert.equal(reopened.library(project).bindings[id], first)
    assert.deepEqual(reopened.page(id).items, [{ value: [1, 2] }])
    assert.deepEqual(reopened.page(other).items, [{}])
  } finally {
    reopened.close()
  }
})
test('only explicitly loaded extensions expose server reducers, persistent private values and opt-in actions', async (t) => {
  const { db, root, access, bridge } = setup(t)
  const folder = resolve('examples/counter')
  const load = (path: string) => installExtension(path, builtins, (id) => db.hasApp(id))
  await assert.rejects(load('examples/counter'))
  await load(folder)
  await assert.rejects(load(folder))
  const app = 'sample-counter'
  const id = db.execute({ type: 'page.create', project, app, action: 'main', name })
  const action = db.page(id).definition
  const host = '127.0.0.1:47821'
  const api = createAPI(new Engine(db, root), host, new EventTarget(), root)
  const path = '/api/extensions/' + id + '/remaining'
  const headers = { host, 'Content-Type': 'application/json', 'X-Orbit-Client': '1' }
  const call = { method: 'POST', body: '12', headers }
  assert.equal((await api.request(path, { ...call, headers: { host } })).status, 403)
  assert.deepEqual(await (await api.request(path, call)).json(), { value: 12 })
  assert.equal((await api.request(path, { ...call, body: '-1' })).status, 409)
  assert.throws(() =>
    db.execute({
      type: 'app.install',
      project,
      manifest: { id: 'spoof', version: 1, name, actions: [action] },
    }),
  )
  access('edit')
  const editor = bridge()
  const query = { type: 'page-tool', task: 1, tool: 'orbit_pages', args: { id, actions: true } } as const
  assert.deepEqual(
    JSON.parse(editor.invoke(query)).actions.map((a: { operation: string }) => a.operation),
    ['increment'],
  )
  const args = { op: 'apply', id, revision: db.page(id).revision, operation: 'increment', input: { by: 4 } }
  const edit = { type: 'page-tool', task: 2, tool: 'orbit_update', args } as const
  assert.throws(() => editor.invoke({ ...edit, args: { ...args, input: { by: 11 } } }))
  editor.invoke(edit)
  const revision = db.page(id).revision
  assert.throws(() =>
    editor.invoke({ ...edit, task: 3, args: { ...args, operation: 'reset', revision, input: null } }),
  )
  db.execute({ type: 'page.apply', id, revision, operation: 'reset', input: null })
  assert.deepEqual(db.page(id).items, [{ count: 0, peak: 4 }])
  const index = builtins.findIndex((a) => a.id === app)
  assert.ok(index >= 0)
  builtins.splice(index, 1)
  assert.deepEqual(db.page(id).items, [{ count: 0, peak: 4 }])
  assert.deepEqual(db.actions(id).actions, [])
  assert.throws(() =>
    db.execute({
      type: 'app.install',
      project,
      manifest: { id: app, version: 1, name, actions: [{ id: 'main', name, kind: 'canvas' }] },
    }),
  )
})
