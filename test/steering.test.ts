import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { Workspace } from '../workspace.ts'
import { Engine } from '../server/engine.ts'
import type { AgentRuntime } from '../server/runtime.ts'
import { createAPI } from '../server/api.ts'
import type { Steering } from '../shared/model.ts'

function setup(t: TestContext, result: boolean | undefined) {
  const db = new Workspace(':memory:')
  t.after(() => db.close())
  const thread = db.ensureMain()
  const send = (prompt: string) => db.execute({ type: 'message.send', thread, request: randomUUID(), prompt })
  const id = send('initial')
  assert.equal(db.claim()?.id, id)
  db.running(id)
  const submitted: string[] = []
  const engine = new Engine(db, '.', {
    canSteer: (run: string) => run === id,
    async steer(_id: string, _request: string, prompt: string) {
      submitted.push(prompt)
      return result
    },
  } as AgentRuntime)
  const input: Steering = { thread, id, request: randomUUID(), prompt: 'change course' }
  return { db, engine, id, thread, send, submitted, input }
}
test('steering is local, scoped to one running turn and idempotent', async (t) => {
  const { db, engine, id, thread, submitted, input } = setup(t, true)
  const host = '127.0.0.1:47821'
  const api = createAPI(engine, host, new EventTarget(), '.')
  const request = (body: object, origin = 'http://' + host) =>
    api.request('/api/steer', {
      method: 'POST',
      headers: { host, origin, 'Content-Type': 'application/json', 'X-Orbit-Client': '1' },
      body: JSON.stringify(body),
    })
  assert.deepEqual(engine.view().steerable, [id])
  assert.equal((await request(input, 'https://remote.invalid')).status, 403)
  assert.equal((await request({ ...input, images: [] })).status, 400)
  await assert.rejects(engine.steer({ ...input, thread: randomUUID() }))
  assert.deepEqual(submitted, [])
  assert.equal((await request(input)).status, 200)
  assert.equal(await engine.steer(input), 'accepted')
  assert.deepEqual(db.inFlight()[0]?.directions, [
    { request: input.request, prompt: input.prompt, status: 'accepted' },
  ])
  await assert.rejects(engine.steer({ ...input, prompt: 'other' }))
  assert.equal(db.messages({ q: 'COURSE', thread }).hits[0]?.snippet, input.prompt)
  assert.equal(db.messages({ q: input.request, thread }).hits.length, 0)
  assert.deepEqual(db.transcript(thread).messages[0].directions, [
    { prompt: input.prompt, status: 'accepted' },
  ])
  db.finish(id, 'done', 'ok')
  await assert.rejects(engine.steer({ ...input, request: randomUUID() }))
  assert.deepEqual(submitted, [input.prompt])
  assert.equal(db.view('preview', 1, thread).runs[0].directions?.[0].status, 'accepted')
})
test('moving the head of a queue respects holds and revisions, and lost ACKs never replay it', async (t) => {
  const { db, engine, id, send, submitted, input } = setup(t, undefined)
  const first = send(input.prompt)
  const second = send('later')
  const move = (row: string) => ({
    ...input,
    prompt: db.run(row).prompt,
    queued: { id: row, revision: db.run(row).revision },
  })
  await assert.rejects(engine.steer(move(second)))
  const original = move(first)
  await assert.rejects(engine.steer({ ...original, prompt: 'changed' }))
  db.execute({ type: 'queue.hold', ...original.queued })
  await assert.rejects(engine.steer(move(first)))
  db.execute({ type: 'queue.edit', ...move(first).queued, prompt: input.prompt })
  await assert.rejects(engine.steer(original))
  const current = move(first)
  assert.equal(await engine.steer(current), 'unconfirmed')
  assert.equal(await engine.steer(current), 'unconfirmed')
  assert.deepEqual(submitted, [input.prompt])
  db.finish(id, 'done', 'ok')
  assert.equal(db.claim()?.id, second)
  assert.equal(db.run(id).directions?.[0].prompt, input.prompt)
})
test('a lost acknowledgement cannot become a second run, even after switching turns', async (t) => {
  const { db, engine, thread, id, input, submitted, send } = setup(t, undefined)
  const sendSame = () =>
    db.execute({ type: 'message.send', thread, request: input.request, prompt: input.prompt })
  assert.equal(await engine.steer(input), 'unconfirmed')
  assert.throws(sendSame, /추가 지시/)
  db.settleDirections(id, [{ request: input.request, status: 'accepted', priorReply: 'kept first answer' }])
  db.confirmDirection(id, input.request, false)
  assert.equal(await engine.steer(input), 'accepted')
  assert.equal(db.messages({ thread, q: 'FIRST ANSWER' }).hits[0]?.snippet, 'kept first answer')
  assert.deepEqual(db.transcript(thread).messages[0].directions, [
    { prompt: input.prompt, status: 'accepted', priorReply: 'kept first answer' },
  ])
  db.finish(id, 'done', 'second answer')
  assert.throws(sendSame, /추가 지시/)
  const next = send('new')
  assert.equal(db.claim()?.id, next)
  db.running(next)
  assert.throws(() => db.reserveDirection({ ...input, id: next }))
  assert.deepEqual(submitted, [input.prompt])
})

test('an unanswered instruction stays recorded and cannot be silently resent', async (t) => {
  const { db, engine, thread, id, input } = setup(t, true)
  assert.equal(await engine.steer(input), 'accepted')
  db.settleDirections(id, [{ request: input.request, status: 'unanswered', priorReply: 'initial reply' }])
  db.confirmDirection(id, input.request, true)
  assert.equal(await engine.steer(input), 'unanswered')
  assert.equal(db.run(id).directions?.[0].priorReply, 'initial reply')
  assert.throws(
    () => db.execute({ type: 'message.send', thread, request: input.request, prompt: input.prompt }),
    /추가 지시/,
  )
})

test('a confirmed refusal leaves the original draft available to enqueue', async (t) => {
  const { db, engine, thread, id, input } = setup(t, false)
  await assert.rejects(engine.steer({ ...input, request: id }))
  assert.equal(await engine.steer(input), 'refused')
  assert.equal(
    db.execute({ type: 'message.send', thread, request: input.request, prompt: input.prompt }),
    input.request,
  )
  assert.equal(db.run(input.request).phase, 'queued')
})

test('steering rechecks approval, pause, and the runtime capability before moving a message', async (t) => {
  const { db, engine, thread, submitted, input } = setup(t, false)
  const unsupported = new Engine(db, '.')
  await assert.rejects(unsupported.steer(input))
  assert.deepEqual(unsupported.view().steerable, [])
  const run = db.run(input.id)
  for (const extra of [
    { automation: 'job' },
    { attempts: 1 },
    { speaker: 'bot' },
    { native_app: 'Calculator' },
    { queue_item: 0 },
    { connector: 1 },
    { parent_run: 'parent' },
  ])
    assert.equal(db.allowsSteering({ ...run, ...extra }), false)
  db.execute({ type: 'thread.pause', id: thread, paused: true })
  await assert.rejects(engine.steer(input))
  db.execute({ type: 'thread.pause', id: thread, paused: false })
  db.execute({ type: 'preferences.thread', id: thread, patch: { approve: true } })
  assert.deepEqual(engine.view().steerable, [])
  await assert.rejects(engine.steer(input))
  assert.deepEqual(submitted, [])
})
