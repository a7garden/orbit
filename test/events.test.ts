import { test } from 'node:test'
import assert from 'node:assert/strict'
import { environment } from './product.ts'
import { Workspace } from '../workspace.ts'
import { digest } from '../server/plugin-sdk.ts'
import { pluginPackage } from '../plugins/records/contract.ts'

test('page subscriptions write across apps once, respect field value and target contract, and do not echo', (t) => {
  const { db, run, path } = environment(t)
  const install = (id: string, project = 'A', version = 1) => {
    const manifest = pluginPackage.parse({
      sdk: 1,
      id,
      version,
      name: id + version,
      fields: [
        { type: 'text', key: 'title', label: 'Title' },
        { type: 'flag', key: 'done', label: 'Done' },
      ],
      agentEdit: false,
    })
    run({ type: 'plugin.install', manifest, project, current: version - 1, approve: digest(manifest) })
    return run({ type: 'page.create', project, app: id, action: 'entries', name: 'Page' })
  }
  const from = install('source'),
    to = install('target'),
    other = install('target', 'B')
  const add = (page: string, dest: string) =>
    run({
      type: 'rule.add',
      project: 'A',
      request: crypto.randomUUID(),
      rule: {
        name: 'Capture',
        page,
        topic: 'page.changed',
        operation: 'add',
        when: { field: 'done', equals: true },
        effect: { type: 'append', page: dest, copy: { title: 'title' }, values: { done: true } },
      },
    })
  assert.throws(() => add(from, other), /같은 프로젝트/)
  const rule = add(from, to)
  add(to, from)
  const send = (done: boolean) =>
    run({
      type: 'page.apply',
      id: from,
      operation: 'add',
      input: { title: 'sensitive title', done },
      revision: db.page(from).revision,
    })
  send(false)
  assert.equal(db.page(to).items.length, 0)
  send(true)
  assert.equal(db.page(to).items[0].title, 'sensitive title')
  assert.equal(db.page(from).items.length, 2)
  assert.equal(db.page(other).items.length, 0)
  const history = db.history('A')
  assert.ok(!JSON.stringify(history).includes('sensitive title'))
  assert.ok(history.events.some((e) => e.cause && e.topic === 'page.changed'))
  const index = history.events[0].seq
  install('target', 'A', 2)
  send(true)
  assert.equal(db.page(to).items.length, 1)
  assert.equal(db.rules('A').find((r) => r.id === rule)?.last, 'blocked')
  assert.ok(db.history('A', undefined, index).events.every((e) => e.seq > index))
  const reopened = new Workspace(path)
  try {
    assert.deepEqual(reopened.rules('A'), db.rules('A'))
    assert.equal(reopened.page(from).items.length, 3)
  } finally {
    reopened.close()
  }
})

test('duplicate message, coalescing, approval, cancellation, no recursive isolated runs or tool access', (t) => {
  const { db, run, thread, dir } = environment(t)
  const source = run({ type: 'project.session', project: 'A', name: 'Work' })
  const subscribe = (topic: string) =>
    run({
      type: 'rule.add',
      project: 'A',
      request: crypto.randomUUID(),
      rule: { name: 'Follow up', topic, effect: { type: 'bot', thread, approval: true, prompt: 'Check' } },
    })
  const id = subscribe('message.received')
  const msg = { type: 'message.send', thread: source, prompt: 'NOT IN JOURNAL', request: crypto.randomUUID() }
  run(msg)
  run(msg)
  run({ ...msg, request: crypto.randomUUID() })
  const approvals = () => db.view('pi').runs.filter((r) => r.phase === 'approval')
  assert.equal(approvals().length, 1)
  assert.equal(db.history('A').events.filter((e) => e.topic === 'message.received').length, 2)
  assert.ok(!JSON.stringify(db.history('A')).includes(msg.prompt))
  const pending = approvals()[0]
  const pause = { type: 'rule.toggle', id, project: 'A', enabled: false, revision: db.rules('A')[0].revision }
  run(pause)
  assert.equal(db.run(pending.id).phase, 'cancelled')
  assert.throws(() => run(pause), /변경/)
  subscribe('run.done')
  const original = db.claim()!
  db.running(original.id)
  db.finish(original.id, 'done', 'sensitive reply')
  assert.equal(approvals().length, 1)
  const next = approvals()[0]
  assert.ok(!next.prompt.includes('sensitive reply'))
  assert.equal(db.isolated(next)?.kind, 'event')
  assert.notEqual(db.executionFolder(next, dir), db.project('A').folder)
  run({ type: 'run.review', id: next.id, revision: next.revision, decision: 'approve' })
  const second = db.claim()!
  assert.equal(second.thread, source)
  db.running(second.id)
  db.finish(second.id, 'failed', 'test')
  const followup = db.claim()!
  assert.equal(followup.id, next.id)
  db.running(followup.id)
  db.finish(followup.id, 'done', 'finished')
  assert.equal(approvals().length, 0)
  assert.equal(db.claim(), null)
  assert.equal(db.rules('A')[0].last, 'done')
  assert.throws(() => db.history('A', -1), /커서/)
  assert.deepEqual(db.history('B').events, [])
})

test('project event journal supports stable incremental and reverse cursors and cannot be mixed', (t) => {
  const { db, run } = environment(t)
  for (let i = 0; i < 55; i++)
    run({ type: 'project.pageAccess', project: 'A', access: i % 2 ? 'read' : 'off' })
  const newest = db.history('A')
  const oldest = db.history('A', newest.next!)
  assert.equal(newest.events.length, 50)
  assert.equal(oldest.events.length, 5)
  const first = db.history('A', undefined, 0)
  assert.deepEqual([...newest.events, ...oldest.events].reverse(), [
    ...first.events,
    ...db.history('A', undefined, first.next!).events,
  ])
  assert.throws(() => db.history('A', 1, 1))
})
