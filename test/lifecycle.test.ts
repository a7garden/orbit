import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { Workspace } from '../workspace.ts'
import { Engine } from '../server/engine.ts'
import { command } from '../shared/model.ts'

function add(db: Workspace, name: string) {
  return db.execute({ type: 'staff.add', name, role: 'Report', project: null })
}

test('a bound employee cannot silently switch between Pi and Roam', (t) => {
  for (const mode of ['pi', 'roam'] as const) {
    const db = new Workspace(':memory:')
    t.after(() => db.close())
    const id = add(db, 'Employee')
    db.requireRuntime('pi')
    db.requireRuntime('roam')
    db.bind(id, (mode === 'pi' ? 'pi:' : '') + randomUUID())
    db.requireRuntime(mode)
    assert.throws(() => db.requireRuntime(mode === 'pi' ? 'roam' : 'pi'), /--data/)
  }
})

test('recent windows preserve old unread and pending work across threads', (t) => {
  const db = new Workspace(':memory:')
  t.after(() => db.close())
  const id = add(db, 'Studio')
  const second = add(db, 'Office')
  const automation = db.execute({
    type: 'automation.save',
    name: 'Report',
    thread: second,
    prompt: 'Test',
    schedule: { kind: 'manual' },
    approval: true,
  })
  const pending = db.execute({ type: 'automation.run', id: automation, request: randomUUID() })
  for (let i = 0; i < 6; i++) {
    const request = db.execute({
      type: 'message.send',
      thread: id,
      prompt: 'test ' + i,
      request: randomUUID(),
    })
    assert.equal(db.claim()?.id, request)
    db.finish(request, 'done', 'done')
  }
  const latest = db.view('offline', 2, id)
  assert(latest.earlier)
  assert.equal(latest.runs[0].id, pending)
  assert.deepEqual(
    latest.runs.slice(1).map((r) => r.prompt),
    ['test 4', 'test 5'],
  )
  assert.equal(db.view('offline', 6, id).earlier, false)
  assert.equal(db.view('offline', 2, second).runs.length, 1)
})

test('archiving waits for outstanding work and restoring never silently restarts schedules', (t) => {
  const db = new Workspace(':memory:')
  t.after(() => db.close())
  const id = add(db, 'QA')
  db.bind(id, 'keep-me')
  const a = db.execute({
    type: 'automation.save',
    name: 'Daily',
    thread: id,
    schedule: { kind: 'daily', at: '15:30' },
    approval: true,
    prompt: 'Test',
  })
  const run = db.execute({ type: 'automation.run', id: a, request: randomUUID() })
  assert.throws(() => db.execute({ type: 'staff.archive', id, archived: true }), /처리/)
  db.execute({ type: 'run.cancel', id: run })
  db.execute({ type: 'staff.archive', id, archived: true })
  assert.throws(() => db.execute({ type: 'thread.pause', id, paused: false }), /복원/)
  assert.throws(() => db.execute({ type: 'automation.pause', id: a, paused: false }), /복원/)
  db.execute({ type: 'staff.archive', id, archived: false })
  assert.equal(db.target(id).session, 'keep-me')
  const automation = db.view('roam').automations[0]
  assert.equal(automation.paused, 1)
  assert.equal(automation.due, null)
})

test('oversized instructions pause only their own automation and record the failure', (t) => {
  const db = new Workspace(':memory:')
  t.after(() => db.close())
  let parent: string | null = null
  for (let n = 0; n < 7; n++) {
    db.addGroup('group' + n, 'x'.repeat(12000), parent)
    parent = 'group' + n
  }
  db.addProject('test', process.cwd(), parent)
  const huge = db.execute({ type: 'staff.add', name: 'Large', role: 'Report', project: 'test' })
  const other = add(db, 'Small')
  for (const thread of [huge, other]) {
    db.execute(
      {
        type: 'automation.save',
        name: 'Once',
        thread,
        schedule: { kind: 'once', at: 2 },
        approval: true,
        prompt: 'Test',
      },
      1,
    )
  }
  db.schedule(3)
  const view = db.view('roam')
  assert.deepEqual(
    view.runs.map((r) => [r.thread, r.phase]),
    [
      [huge, 'failed'],
      [other, 'approval'],
    ],
  )
  assert.equal(view.automations[0].paused, 1)
  assert.equal(view.automations[1].paused, 0)
})

test('native requests are unavailable without Cua, always require a separate review, and are rejected on role change', async (t) => {
  const db = new Workspace(':memory:')
  t.after(() => db.close())
  const thread = add(db, 'Dev')
  const engine = new Engine(db, '.', {
    async open() {
      throw Error('not called')
    },
    async send() {
      throw Error('not called')
    },
    async read() {
      throw Error('not called')
    },
    async stop() {
      return false
    },
  })
  const request = command.parse({
    type: 'message.send',
    thread,
    prompt: 'Review',
    nativeApp: 'Calculator',
    request: randomUUID(),
  })
  await assert.rejects(engine.execute(request), /Cua/)
  engine.tools = { cua: 'test', chrome: false, cuaReady: false }
  await assert.rejects(engine.execute(request), /Cua/)
  engine.tools.cuaReady = true
  const id = await engine.execute(request)
  const row = db.run(id)
  assert.equal(row.phase, 'approval')
  assert.match(row.context, /Calculator/)
  assert.equal(db.claim(), null)
  await engine.execute({ type: 'staff.edit', id: thread, name: 'Dev', role: 'Changed' })
  await assert.rejects(
    engine.execute({ type: 'run.review', id, revision: row.revision, decision: 'approve' }),
    /지침/,
  )
  await engine.execute({ type: 'run.review', id, revision: row.revision, decision: 'reject' })
  assert.equal(db.run(id).phase, 'rejected')
  await engine.close()
})
