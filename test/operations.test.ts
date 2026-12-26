import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { mkdtempSync, rmSync, writeFileSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { Workspace } from '../workspace.ts'
import { Engine } from '../server/engine.ts'
import { createAPI } from '../server/api.ts'
import { summarizeUsage } from '../shared/usage.ts'
import { type Command, nextDue, schedule } from '../shared/model.ts'
import type { AgentRuntime } from '../server/runtime.ts'

const now = Date.UTC(2026, 11, 18, 9, 0) // Friday, 18 KST
function setup(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'orbit-'))
  const db = new Workspace(join(dir, 'orbit.sqlite'))
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  db.addGroup('Games', 'Mute')
  db.addGroup('2D', 'Pixels', 'Games')
  db.execute({ type: 'pack.save', id: 'Test', instructions: 'Run tests' })
  db.execute({ type: 'project.add', id: 'Game', group: '2D', folder: dir, packs: ['Test'] })
  const thread = db.execute({ type: 'staff.add', name: 'QA', role: 'Review', project: 'Game' })
  const save = {
    type: 'automation.save',
    name: 'Report',
    thread,
    prompt: 'Status?',
    approval: true,
    schedule: { kind: 'daily', at: '18:00' },
  } as const
  const id = db.execute(save, now - 1)
  const run = () => db.execute({ type: 'automation.run', id, request: crypto.randomUUID() })
  return { dir, db, id, thread, save, run }
}

test('KST produces strict next occurrences with no duplicate at the exact boundary', () => {
  assert.equal(nextDue({ kind: 'once', at: now }, now), null)
  assert.equal(nextDue({ kind: 'weekdays', at: '18:00' }, now), now + 3 * 86400000)
  assert.equal(nextDue({ kind: 'weekly', day: 5, at: '18:00' }, now), now + 7 * 86400000)
  assert.equal(nextDue({ kind: 'daily', at: '00:00' }, now), now + 6 * 3600000)
})

test('weekly cron checks bounds, weekday wrap, minute lists and exact boundaries in KST', () => {
  const cron = (expression: string) => ({ kind: 'cron', expression, graceMinutes: 720 }) as const
  for (const invalid of [
    '* * * *',
    '* * 1 * *',
    '* * * 1 *',
    '*/0 * * * *',
    '60 * * * *',
    '0 24 * * *',
    '0 1 * * 5-1',
    '0 1 * * 7',
    '1,,5 * * * *',
  ]) {
    assert.equal(schedule.safeParse(cron(invalid)).success, false, invalid)
  }
  assert.equal(nextDue(cron('*/30 9-18 * * 1-5'), now), now + 1800000)
  assert.equal(nextDue(cron('*/30 9-18 * * 1-5'), now + 1800000), now + 63 * 3600000)
  assert.equal(nextDue(cron('5,35 */2 * * *'), now + 35 * 60000), now + 125 * 60000)
  assert.equal(nextDue(cron('0 18 * * 5'), now), now + 7 * 86400000)
  assert.equal(nextDue(cron('0 0 * * 0,3'), now), now + 30 * 3600000)
})

test('cron catches up at most once inside grace and explains expired and overlapping slots', (t) => {
  const { db, save, id } = setup(t)
  db.execute(
    { ...save, id, schedule: { kind: 'cron', expression: '0 18 * * *', graceMinutes: 720 } },
    now - 1,
  )
  assert.deepEqual(db.scheduleTick(now + 720 * 60000 + 1), { ids: [], changed: true })
  const current = () => db.view('offline').automations.find((a) => a.id === id)!
  assert.equal(current().skip_reason, 'expired')
  assert.equal(current().due, now + 86400000)
  const wake = now + 4 * 86400000 + 720 * 60000
  const first = db.schedule(wake)
  assert.equal(first.length, 1)
  assert.deepEqual(db.scheduleTick(wake), { ids: [], changed: false })
  assert.equal(db.schedule(wake + 86400000).length, 1)
  assert.equal(db.run(first[0]).phase, 'cancelled')
  assert.equal(current().skip_reason, 'expired')
  assert.equal(db.view('offline').runs.length, 2)
})

test('host checks gate automatic and manual dispatch without exposing shell input or output', { skip: !process.getuid }, async (t) => {
  const { db, dir, save, id, run } = setup(t)
  const prior = process.env.ORBIT_CHECKS_DIR
  const checks = mkdtempSync(join(tmpdir(), 'orbit-checks-'))
  process.env.ORBIT_CHECKS_DIR = checks
  t.after(() => {
    if (prior === undefined) delete process.env.ORBIT_CHECKS_DIR
    else process.env.ORBIT_CHECKS_DIR = prior
    rmSync(checks, { recursive: true, force: true })
  })
  const sent: string[] = []
  const engine = new Engine(db, dir, {
    async open() { return 'test' },
    async send(_, request) { sent.push(request) },
    async read() { return { state: 'working', answers: [] } },
    async stop() { return true },
  })
  t.after(() => engine.close())
  db.execute({ ...save, id, approval: false, schedule: { ...save.schedule, checkSeconds: 2 } }, now - 1)
  const file = join(checks, id)
  const install = (exit: number) => writeFileSync(file, `#!/bin/sh\necho PRIVATE\nexit ${exit}\n`, { mode: 0o700 })
  async function dispatch(request: string) {
    engine.tick(now)
    await engine.settle()
    const result = db.run(request)
    assert.doesNotMatch(result.result ?? '', /PRIVATE/)
    return result.phase
  }
  install(1)
  assert.equal(await dispatch(db.schedule(now)[0]), 'cancelled')
  install(2)
  assert.equal(await dispatch(run()), 'failed')
  rmSync(file)
  assert.equal(await dispatch(run()), 'failed')
  symlinkSync('/usr/bin/true', file)
  assert.equal(await dispatch(run()), 'failed')
  rmSync(file)
  install(0)
  const accepted = run()
  assert.equal(await dispatch(accepted), 'running')
  assert.deepEqual(sent, [accepted])
})

test('manual dispatch and scheduled dispatch share one pending slot; pause does not block chat', (t) => {
  const { db, save, id, thread } = setup(t)
  db.execute({ ...save, id, approval: false }, now - 1)
  const request = db.schedule(now)[0]
  const manual = { type: 'automation.run', id, request: crypto.randomUUID() } as const
  assert.throws(() => db.execute(manual, now), /진행 중/)
  db.execute({ type: 'automation.pause', id, paused: true }, now)
  assert.equal(db.claim(now), null)
  assert.equal(db.run(request).phase, 'queued')
  const chat = db.execute({ type: 'message.send', thread, request: crypto.randomUUID(), prompt: 'new' }, now)
  assert.equal(db.claim(now)?.id, chat)
  db.finish(chat, 'done', 'done', now)
  db.execute({ type: 'automation.pause', id, paused: false }, now)
  assert.equal(db.claim(now)?.id, request)
  assert.throws(() => db.execute(manual, now), /진행 중/)
  db.finish(request, 'done', 'result', now)
  assert.equal(db.execute(manual, now), manual.request)
  assert.equal(db.execute(manual, now), manual.request)
  assert.deepEqual(db.schedule(now + 86400000), [])
  assert.equal(db.view('offline').automations[0].skip_reason, 'pending')
  db.finish(db.claim(now + 86400000)!.id, 'done', 'ok', now + 86400000)
  assert.equal(db.view('offline').automations[0].skip_reason, null)
})

test('scheduled grace covers approval and queue delays, but not an explicit manual retry', (t) => {
  const { db, save, id } = setup(t)
  for (const approval of [true, false]) {
    db.execute(
      { ...save, id, approval, schedule: { kind: 'cron', expression: '0 18 * * *', graceMinutes: 1 } },
      now - 1,
    )
    const request = db.schedule(now + 59000)[0]
    if (approval)
      db.execute(
        { type: 'run.review', id: request, decision: 'approve', revision: db.run(request).revision },
        now + 60001,
      )
    assert.equal(db.claim(now + 60001), null)
    assert.equal(db.run(request).phase, 'cancelled')
  }
  const manual = db.execute({ type: 'automation.run', id, request: crypto.randomUUID() }, now + 61000)
  assert.equal(db.claim(now + 3600000)?.id, manual)
})

test('fresh automation runs never replace a bot session or reuse previous CLI transcripts', (t) => {
  const { db, id, save, run, thread } = setup(t)
  db.bind(thread, 'pi:original')
  db.execute({ ...save, id, approval: false, schedule: { kind: 'manual', freshSession: true } })
  for (const session of ['pi:first', 'pi:second']) {
    const request = run()
    const row = db.claim()!
    assert.equal(row.id, request)
    assert.equal(db.session(row), null)
    assert.equal(db.cliHistory(row), '')
    db.bindRun(row, session)
    assert.throws(() => db.bindRun(row, 'pi:replacement'))
    assert.equal(db.session(db.run(request)), session)
    const stats = { total: 10, input: 8, output: 2, model: session, context: null, capacity: 100, at: now }
    db.recordRunUsage(row, stats)
    db.recordRunUsage(row, stats)
    db.finish(request, 'done', 'separate context')
    assert.equal(db.target(thread).session, 'pi:original')
  }
  db.execute({ ...save, id, approval: false, schedule: { kind: 'manual' } })
  const view = db.view('pi')
  assert.equal(view.usage?.[thread], undefined)
  assert.deepEqual(summarizeUsage(view, 'automation'), [{ key: id, name: 'Report', input: 16, output: 4, total: 20 }])
  assert.equal(summarizeUsage(view, 'thread')[0].total, 20)
  assert.deepEqual(summarizeUsage(view, 'model').map(m => m.total), [10, 10])
  const shared = db.run(run())
  assert.equal(db.session(shared), 'pi:original')
  assert.equal(db.cliHistory(shared), '')
  db.requirePiSessions()
})

test('moving a project only changes its group chain', (t) => {
  const { db } = setup(t)
  const before = db.project('Game')
  const move = (group: string | null) => db.execute({ type: 'project.move', id: 'Game', group })
  assert.equal(move('Games'), 'Game')
  assert.deepEqual(db.project('Game').groups.map((g) => g.id), ['Games'])
  assert.throws(() => move('missing'), /FOREIGN/)
  assert.deepEqual(db.project('Game').groups.map((g) => g.id), ['Games'])
  move(null)
  assert.deepEqual(db.project('Game').groups, [])
  move('2D')
  assert.deepEqual(db.project('Game'), before)
})

test('nested membership changes are atomic and cycles are rejected', (t) => {
  const { db } = setup(t)
  assert.throws(
    () => db.execute({ type: 'group.edit', id: 'Games', parent: '2D', instructions: 'bad' }),
    /하위/,
  )
  assert.throws(
    () => db.execute({ type: 'project.edit', id: 'Game', group: null, packs: ['missing'] }),
    /FOREIGN/,
  )
  assert.deepEqual(db.project('Game').packs, ['Test'])
  assert.deepEqual(
    db.project('Game').groups.map((g) => g.id),
    ['Games', '2D'],
  )
})

test('missed cadence coalesces, pause suspends, and one-shot runs once', (t) => {
  const { db, thread, id, save } = setup(t)
  db.execute({ type: 'thread.pause', id: thread, paused: true })
  assert.equal(db.schedule(now).length, 0)
  db.execute({ type: 'thread.pause', id: thread, paused: false })
  assert.equal(db.schedule(now + 10 * 86400000).length, 1)
  assert.equal(db.schedule(now + 11 * 86400000).length, 0)
  db.execute({ ...save, id, schedule: { kind: 'once', at: now + 1 } }, now)
  assert.equal(db.schedule(now + 1).length, 1)
  assert.equal(db.schedule(now + 2).length, 0)
  assert.deepEqual(
    db.view('offline').runs.map((r) => r.phase),
    ['cancelled', 'approval'],
  )
})

test('approval binds the displayed role and inherited instructions; edits invalidate pending work', (t) => {
  const { db, run, save, id } = setup(t)
  const row = db.run(run())
  assert.match(row.context, /Review[^]*Mute[^]*Pixels[^]*Run tests/)
  const review = { type: 'run.review', id: row.id, revision: row.revision, decision: 'approve' } as const
  assert.throws(() => db.execute({ ...review, revision: crypto.randomUUID() }), /처리/)
  db.updateGroup('Games', 'Do not run')
  assert.throws(() => db.execute(review), /지침/)
  db.execute({ ...save, id, prompt: 'new' })
  assert.equal(db.run(row.id).phase, 'cancelled')
  assert.throws(() => db.execute(review), /처리/)
  assert.equal(db.claim(), null)
})

test('same request is idempotent and the same session never gets two concurrent turns', async (t) => {
  const { db, thread, dir, run } = setup(t)
  const sent: string[] = []
  const runtime: AgentRuntime = {
    async open() {
      return 'session'
    },
    async send(session, id, text) {
      assert.equal(session, 'session')
      sent.push(id)
      assert.match(text, /Review[^]*Mute[^]*Pixels/)
    },
    async read() {
      return { state: 'idle', answers: [{ requestId: sent.at(-1)!, text: 'success' }] }
    },
    async stop() {
      return true
    },
  }
  const engine = new Engine(db, dir, runtime)
  const approval = db.run(run())
  const review = {
    type: 'run.review',
    id: approval.id,
    decision: 'approve',
    revision: approval.revision,
  } as const
  await engine.execute(review)
  await assert.rejects(engine.execute(review), /처리/)
  const input = { type: 'message.send', thread, request: crypto.randomUUID(), prompt: 'go' } as const
  await engine.execute(input)
  await engine.execute(input)
  await assert.rejects(engine.execute({ ...input, prompt: 'other' }), /다른 요청/)
  for (const count of [1, 1, 2]) {
    engine.tick(now)
    await engine.settle()
    assert.equal(sent.length, count)
  }
  assert.equal(db.run(approval.id).unread, 1)
  assert.equal(db.run(approval.id).phase, 'done')
  assert.equal(db.run(input.request).phase, 'running')
  await engine.execute({ type: 'run.cancel', id: input.request })
  assert.equal(db.run(input.request).phase, 'cancelled')
  await engine.close()
})

test('lost send acknowledgement pauses the thread without replaying the action', async (t) => {
  const { db, dir, thread } = setup(t)
  let calls = 0
  const engine = new Engine(db, dir, {
    async open() {
      return 'test'
    },
    async send() {
      calls++
      throw Error('unknown')
    },
    async read() {
      throw Error()
    },
    async stop() {
      return false
    },
  })
  const send = (): Command => ({ type: 'message.send', thread, request: crypto.randomUUID(), prompt: 'go' })
  const id = await engine.execute(send())
  await engine.execute(send())
  engine.tick(now)
  await engine.settle()
  assert.equal(db.run(id).phase, 'uncertain')
  engine.tick(now)
  await engine.settle()
  assert.equal(calls, 1)
  assert.equal(db.target(thread).paused, 1)
  await engine.close()
})

test('local API: same-origin clients only; invalid data does not write and offline never queues silent dispatch', async (t) => {
  const { db, dir, thread } = setup(t)
  const engine = new Engine(db, dir)
  const host = '127.0.0.1:47821'
  const api = createAPI(engine, host, new EventTarget(), dir)
  const headers = { host, 'X-Orbit-Client': '1', 'Content-Type': 'application/json' }
  const request = (data: unknown, extra = {}) =>
    api.request('/api/commands', {
      method: 'POST',
      headers: { ...headers, ...extra },
      body: JSON.stringify(data),
    })
  const staff = { type: 'staff.add', name: 'New', role: 'Plan', project: null }
  assert.equal((await request(staff, { Origin: 'https://other.invalid' })).status, 403)
  assert.equal((await request(staff, { host: 'other.invalid' })).status, 403)
  assert.equal((await request(staff, { 'X-Orbit-Client': '' })).status, 403)
  assert.equal((await request({ ...staff, session: 'forbidden' })).status, 400)
  assert.equal(
    (await request({ type: 'message.send', thread, request: crypto.randomUUID(), prompt: 'no' })).status,
    409,
  )
  assert.equal(db.view('offline').runs.length, 0)
  assert.equal((await request(staff)).status, 200)
  assert.equal((await request(staff)).status, 409)
  const response = await api.request('/api/state', { headers })
  assert.equal(response.status, 200)
  assert.doesNotMatch(await response.text(), /"session":/)
})
