import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { Workspace } from '../workspace.ts'
import { Engine } from '../server/engine.ts'
import { createAPI } from '../server/api.ts'
import { type Command, nextDue } from '../shared/model.ts'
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
