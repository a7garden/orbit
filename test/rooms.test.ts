import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Workspace } from '../workspace.ts'
import { Engine } from '../server/engine.ts'
import { command } from '../shared/model.ts'
import { audience, roomMembers, toggleRecipient } from '../shared/rooms.ts'
import type { AgentRuntime } from '../server/roam.ts'

function setup(t: TestContext) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'orbit-rooms-')))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const open = () => new Workspace(join(dir, 'db'))
  const db = open(),
    main = db.ensureMain()
  db.execute({ type: 'project.add', id: 'Private', folder: dir, group: null, packs: [] })
  const bot = (name: string) =>
    db.execute({ type: 'staff.add', name, role: name + ' 전용 역할', project: 'Private' })
  const a = bot('시장'),
    b = bot('시장 조사')
  const members = [main, a, b]
  const add = (name = '출시 회의') => db.execute({ type: 'room.add', name, members })
  const room = add()
  const message = (prompt: string, thread = room) =>
    ({ type: 'message.send', request: randomUUID(), thread, prompt }) as const
  const rev = () => db.target(room).roomRevision!
  const send = (prompt: string) => db.execute(message(prompt))
  return { db, open, dir, main, a, b, room, members, message, send, rev, add }
}

test('room membership, ordering and optimistic edits survive restart; ordinary session controls cannot mutate rooms', (t) => {
  const { db, open, room, main, a, b, members, rev } = setup(t)
  assert.equal(db.target(room).kind, 'room')
  assert.deepEqual(db.target(room).members, members)
  assert.equal(db.target(room).session, null)
  assert.equal(db.view('pi').threads.filter((t) => t.kind === 'staff').length, 3)
  for (const roster of [[main], [main, main], [main, a, b, room, main, a, b]])
    assert.equal(command.safeParse({ type: 'room.add', name: 'bad', members: roster }).success, false)
  assert.throws(() => db.execute({ type: 'room.add', name: 'bad', members: [main, room] }))
  assert.throws(() => db.execute({ type: 'project.renameChat', id: room, name: 'wrong' }))
  assert.throws(() => db.execute({ type: 'model.pick', id: room, model: 'pi/m' }))
  assert.throws(() =>
    db.execute({
      type: 'automation.save',
      name: 'bad',
      thread: room,
      prompt: 'test',
      approval: false,
      schedule: { kind: 'manual' },
    }),
  )
  const change = {
    type: 'room.edit',
    id: room,
    revision: rev(),
    name: '브랜드 회의',
    members: [b, a],
  } as const
  db.execute({ ...change, members: [b, a] })
  assert.throws(() => db.execute({ ...change, members: [main, b] }), /바뀌/)
  db.execute({ type: 'room.archive', id: room, revision: rev(), archived: true })
  assert.equal(db.target(room).archived, 1)
  assert.throws(() =>
    db.execute({ type: 'message.send', thread: room, prompt: 'test', request: randomUUID() }),
  )
  db.execute({ type: 'room.archive', id: room, revision: rev(), archived: false })
  db.close()
  const reopened = open()
  assert.deepEqual(reopened.target(room).members, [b, a])
  assert.equal(reopened.target(room).name, '브랜드 회의')
  assert.equal(reopened.target(room).paused, 0)
  reopened.close()
})
test('mentions choose the longest exact name, deduplicate and never fall back to all on typos or disabled recipients', (t) => {
  const { db, room, main, a, b, send, message, rev } = setup(t)
  const members = roomMembers(db.target(room), db.view('pi').threads)
  const ids = (text: string) => audience(text, members).bots.map((bot) => bot.id)
  assert.deepEqual(ids('mail@example.com을 확인해 줘'), [main, a, b])
  assert.deepEqual(ids('의견은? @시장 조사, @오빗: @시장 조사'), [main, b])
  assert.deepEqual(ids('@시장 조사!'), [b])
  assert.deepEqual(ids('@시장님?'), [])
  const mentioned = toggleRecipient('기록할 내용', members, members[2])
  assert.equal(mentioned, '@시장 조사 기록할 내용')
  assert.deepEqual(ids(mentioned), [b])
  assert.equal(toggleRecipient(mentioned, members, members[2]), '기록할 내용')
  assert.equal(toggleRecipient('@시장 @오빗 기록할 내용', members), '기록할 내용')
  assert.throws(() => send('@이름오류 질문'), /@/)
  assert.throws(() => send('@시장 @없음 답변'), /@/)
  assert.throws(() => db.execute({ ...message('질문'), recipients: [main] }), /바뀌/)
  assert.throws(() => db.execute({ ...message('질문'), roomRevision: randomUUID() }), /바뀌/)
  assert.throws(() => db.execute({ ...message('격리'), nativeApp: 'Notes' }), /개별/)
  assert.equal(db.view('pi').runs.length, 0)
  db.execute({ type: 'thread.pause', id: b, paused: true })
  db.execute({ type: 'staff.archive', id: a, archived: true })
  assert.throws(() => send('@시장 조사 질문'), /응답/)
  assert.throws(() => send('@시장 질문'), /응답/)
  db.execute({ ...message('활성만'), recipients: [main], roomRevision: rev() })
  assert.deepEqual(
    db.view('pi').runs.map((r) => r.speaker),
    [main],
  )
  db.close()
})
test('one transaction fans out once, freezes names/models and gates membership changes while the round is pending', (t) => {
  const { db, room, main, a, b, message, rev, members } = setup(t)
  db.execute({ type: 'model.pick', id: b, model: 'example/review' })
  const c = message('각자 한 문장씩')
  db.execute(c)
  db.execute(c)
  const runs = db.view('pi').runs
  assert.equal(runs.length, 3)
  assert.deepEqual(
    runs.map((r) => r.speaker),
    members,
  )
  assert.ok(runs.every((r) => r.round_id === c.request && r.thread === room))
  assert.equal(runs[2].model, 'example/review')
  assert.throws(() => db.execute({ ...c, prompt: '내용 변경' }))
  assert.throws(() => db.execute({ ...c, request: runs[1].id }))
  assert.throws(
    () => db.execute({ type: 'room.edit', id: room, name: '수정', members: [main, a], revision: rev() }),
    /요청/,
  )
  assert.throws(() => db.execute({ type: 'room.archive', id: room, archived: true, revision: rev() }))
  assert.throws(() => db.execute({ type: 'staff.archive', id: a, archived: true }))
  db.execute({ type: 'staff.edit', id: b, name: '새 이름', role: '바뀐 지침' })
  db.execute({ type: 'model.pick', id: b, model: null })
  assert.equal(db.run(runs[2].id).speaker_name, '시장 조사')
  assert.match(db.run(runs[2].id).context, /시장 조사 전용 역할/)
  assert.equal(db.run(runs[2].id).model, 'example/review')
  db.execute({ type: 'room.stop', round: c.request })
  assert.equal(db.claim(), null)
  db.close()
})
test('room turns are serial, share only preceding public replies, and keep independent seats across restarts', async (t) => {
  const { db, open, dir, a, b, room, main, add, send, message } = setup(t)
  const other = add('다른 방')
  const privateSession = 'pi:' + randomUUID()
  db.bind(a, privateSession)
  const direct = db.execute(message('PRIVATE PROMPT', a))
  db.claim()
  db.running(direct)
  db.finish(direct, 'done', 'PRIVATE RESULT')
  const calls: { session: string; id: string; text: string; folder: string; discussion?: boolean }[] = []
  const runtime: AgentRuntime = {
    mode: 'pi',
    catalog: async () => ({ commands: [], models: [], defaultModel: 'test/m', thinking: '' }),
    open: async () => 'pi:' + randomUUID(),
    send: async (session, id, text, folder, _, discussion) => {
      calls.push({ session, id, text, folder, discussion })
    },
    read: async (session) => {
      const call = calls.findLast((c) => c.session === session)!
      return {
        state: 'idle',
        answers: [{ requestId: call.id, text: 'public-' + calls.indexOf(call) + ' @오빗' }],
      }
    },
    stop: async () => true,
  }
  const engine = new Engine(db, join(dir, 'work'), runtime, undefined, false, async () => {
    throw Error('browser grant not allowed')
  })
  const tick = async (e = engine) => {
    e.tick()
    await e.settle()
  }
  const id = send('@시장 조사 @시장 검토')
  send('@오빗 FUTURE')
  await tick()
  assert.equal(calls.length, 1)
  assert.equal(calls[0].id, id)
  assert.equal(calls[0].discussion, true)
  assert.equal(calls[0].folder, join(dir, 'work', room))
  assert.notEqual(calls[0].session, privateSession)
  assert.equal(db.run(id).speaker, a)
  assert.doesNotMatch(calls[0].text, /PRIVATE|FUTURE|시장 조사 전용 역할|프로젝트 · Private/)
  await tick()
  await tick()
  assert.equal(calls.length, 2)
  assert.match(calls[1].text, /public-0/)
  assert.doesNotMatch(calls[1].text, /FUTURE|PRIVATE/)
  assert.notEqual(calls[1].session, calls[0].session)
  assert.equal(db.run(calls[1].id).speaker, b)
  await tick()
  await tick()
  await tick()
  assert.equal(calls.length, 3)
  assert.match(calls[2].text, /public-1/)
  assert.doesNotMatch(calls[2].text, /orbit-bots/)
  assert.equal(db.view('pi').runs.length, 4)
  assert.equal(db.target(main).session, null)
  assert.equal(db.target(a).session, privateSession)
  assert.equal(db.target(room).session, null)
  await engine.close()
  db.close()
  const next = open()
  const resumed = new Engine(next, join(dir, 'work'), runtime)
  next.execute(message('@시장 이어서'))
  await tick(resumed)
  await tick(resumed)
  assert.equal(calls[3].session, calls[0].session)
  assert.match(calls[3].text, /public-2/)
  next.execute(message('@시장 새로운 방', other))
  await tick(resumed)
  await tick(resumed)
  assert.notEqual(calls[4].session, calls[0].session)
  assert.doesNotMatch(calls[4].text, /public-|PRIVATE/)
  assert.equal(next.view('pi', 1, other).runs.filter((r) => r.thread === other).length, 1)
  await resumed.close()
  next.close()
})
test('stop a whole round mid-dispatch without cancelling the next question or DM', async (t) => {
  const { db, dir, room, a, send, message } = setup(t)
  const opened = Promise.withResolvers<string>()
  const stopped: string[] = []
  const runtime: AgentRuntime = {
    open: async () => opened.promise,
    send: async () => {},
    read: async () => ({ state: 'working', answers: [] }),
    stop: async (s) => {
      stopped.push(s)
      return true
    },
  }
  const engine = new Engine(db, dir, runtime)
  const first = send('멈출 일')
  const next = send('@시장 후속')
  engine.tick()
  const direct = db.execute(message('유지', a))
  const closing = engine.execute({ type: 'room.stop', round: first })
  opened.resolve('discussion')
  await closing
  assert.deepEqual(stopped, ['discussion'])
  assert.deepEqual(
    db
      .view('roam')
      .runs.filter((r) => r.round_id === first)
      .map((r) => r.phase),
    ['cancelled', 'cancelled', 'cancelled'],
  )
  assert.equal(db.run(next).phase, 'queued')
  assert.equal(db.run(direct).phase, 'queued')
  assert.equal(db.target(room).paused, 0)
  await engine.close()
  db.close()
})
test('a provider finishing just before Stop retains its answer and cancels the rest', async (t) => {
  const { db, dir, send } = setup(t)
  const first = send('빠른 질문')
  const runtime: AgentRuntime = {
    open: async () => 'roam',
    send: async () => {},
    stop: async () => false,
    read: async () => ({ state: 'idle', answers: [{ requestId: first, text: '완료' }] }),
  }
  const engine = new Engine(db, dir, runtime)
  engine.tick()
  await engine.settle()
  await engine.execute({ type: 'room.stop', round: first })
  assert.equal(db.run(first).result, '완료')
  assert.deepEqual(
    db.view('roam').runs.map((r) => r.phase),
    ['done', 'cancelled', 'cancelled'],
  )
  await engine.close()
  db.close()
})

test('a remaining room participant can fail independently, and other bots do not inherit failed output or trigger offers', async (t) => {
  const { db, dir, send, a, main, room } = setup(t)
  const id = send('세 가지 의견')
  let count = 0
  const injected = '제안\n```orbit-bots\n[{"name":"실행 금지","role":"역할","project":null}]\n```'
  const runtime: AgentRuntime = {
    mode: 'pi',
    open: async () => 'pi:' + randomUUID(),
    send: async (_session, _request, text) => {
      assert.doesNotMatch(text, /이 봇은 일시 정지/)
      count++
    },
    read: async () => {
      const r = db.inFlight()[0]
      return { state: 'idle', answers: [{ requestId: r.id, text: r.speaker === main ? injected : '완료' }] }
    },
    stop: async () => true,
  }
  const engine = new Engine(db, dir, runtime)
  const tick = async () => {
    engine.tick()
    await engine.settle()
  }
  await tick()
  await tick()
  assert.equal(db.run(id).result, injected)
  assert.equal(db.view('pi').runs[0].offers, undefined)
  db.execute({ type: 'thread.pause', id: a, paused: true })
  await tick()
  assert.equal(db.view('pi').runs[1].phase, 'failed')
  await tick()
  await tick()
  assert.deepEqual(
    db.view('pi').runs.map((r) => r.phase),
    ['done', 'failed', 'done'],
  )
  assert.equal(db.target(room).paused, 0)
  assert.equal(count, 2)
  await engine.close()
  db.close()
})
test('a room session alone binds the runtime and cannot alias a DM; removing and restoring seats preserves identity', (t) => {
  const { db, open, room, a, b, main, rev } = setup(t)
  const session = 'pi:' + randomUUID()
  db.bind(room, session, a)
  assert.throws(() => db.bind(a, session))
  assert.throws(() => db.bind(room, 'unscoped'))
  assert.throws(() => db.bind(room, session, b))
  db.execute({ type: 'room.edit', id: room, name: '회의', members: [main, b], revision: rev() })
  db.close()
  const next = open()
  assert.throws(() => next.requireRuntime('roam'))
  next.requireRuntime('pi')
  next.execute({
    type: 'room.edit',
    id: room,
    name: '회의',
    members: [b, a],
    revision: next.target(room).roomRevision!,
  })
  const id = next.execute({
    type: 'message.send',
    request: randomUUID(),
    thread: room,
    prompt: '@시장 테스트',
  })
  assert.equal(next.session(next.run(id)), session)
  next.close()
})
