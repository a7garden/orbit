import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync, rmSync } from 'node:fs'
import { Workspace } from '../workspace.ts'
import { Engine } from '../server/engine.ts'
import { LocalPi } from '../server/local-pi.ts'
import { makePreview } from '../server/preview.ts'
import { sessionTitle, splitTitle, titleProgress } from '../server/session-title.ts'

function setup(t: TestContext, title: (model: string, prompt: string) => Promise<string>) {
  const root = mkdtempSync(join(tmpdir(), 'orbit-title-'))
  const db = new Workspace(join(root, 'test.sqlite'))
  let requestId = ''
  const engine = new Engine(db, root, {
    open: async () => randomUUID(),
    send: async (_, id) => {
      requestId = id
    },
    read: async () => ({ state: 'idle', answers: [{ requestId, text: '답변' }] }),
    stop: async () => true,
    title,
  })
  t.after(async () => {
    await engine.close()
    db.close()
    rmSync(root, { recursive: true, force: true })
  })
  const add = (name?: string) => {
    const id = db.execute({ type: 'session.add', project: null, name })
    db.execute({ type: 'model.pick', id, model: 'offline/orbit-model' })
    return id
  }
  async function turn(thread: string, prompt = '사이드바에 닫기 버튼을 만들어줘') {
    const request = randomUUID()
    db.execute({ type: 'message.send', thread, request, prompt })
    engine.tick()
    await engine.settle()
    engine.tick()
    await engine.settle()
    assert.equal(db.run(request).result, '답변')
  }
  return { db, add, turn }
}

test('only the first successful reply of an unnamed chat requests a title on the same model', async (t) => {
  const calls: string[][] = []
  const { db, add, turn } = setup(t, async (...args) => {
    calls.push(args)
    return '“사이드바 세션 닫기”'
  })
  const id = add()
  await turn(id)
  await turn(id, '다음 메시지')
  assert.equal(db.target(id).name, '사이드바 세션 닫기')
  await turn(add('직접 지은 이름'))
  db.execute({ type: 'preferences.host', patch: { autoTitle: false } })
  await turn(add())
  assert.deepEqual(calls, [['offline/orbit-model', '사이드바에 닫기 버튼을 만들어줘']])
})

test('a slow title never blocks the reply or overwrites a manual rename; failures keep the fallback', async (t) => {
  const late = Promise.withResolvers<string>()
  let calls = 0
  const { db, add, turn } = setup(t, async () => {
    if (++calls === 1) return late.promise
    throw Error('provider unavailable')
  })
  const id = add()
  await turn(id)
  db.execute({ type: 'project.renameChat', id, name: '내 제목' })
  late.resolve('자동 제목')
  const other = add()
  await turn(other, '요청 원문')
  assert.equal(calls, 2)
  assert.equal(db.target(id).name, '내 제목')
  assert.equal(db.target(other).name, '요청 원문')
})

test('CLI metadata is excluded from streamed and saved replies; reject malformed labels', () => {
  const answer = '완료했습니다.\n<orbit-title>버튼 추가</orbit-title>'
  let stream = ''
  const accept = titleProgress((chunk) => {
    stream += chunk
  })
  for (const char of answer) accept(char)
  assert.equal(stream, '완료했습니다.')
  assert.deepEqual(splitTitle(answer), { body: stream, title: '버튼 추가' })
  assert.equal(splitTitle('일반 답변').body, '일반 답변')
  for (const bad of ['  ', '<html>', '제목\n설명', 'a'.repeat(37)]) assert.equal(sessionTitle(bad), undefined)
})

test(
  'the real preview engine sends a second, tool-free title request after the reply',
  { timeout: 30000 },
  async (t) => {
    const calls: number[][] = []
    const demo = await makePreview((messages, tools) => {
      calls.push([messages, tools])
    })
    const runtime = new LocalPi(join(demo.dir, 'sessions'), { preview: demo.env })
    const db = new Workspace(join(demo.dir, 'title.sqlite'))
    const id = db.execute({ type: 'session.add', project: null })
    const named = Promise.withResolvers<void>()
    const engine = new Engine(
      db,
      join(demo.dir, 'staff'),
      runtime,
      () => {
        if (db.target(id).name === '세션 제목 자동 생성') named.resolve()
      },
      true,
    )
    t.after(async () => {
      await engine.close()
      await runtime.close()
      db.close()
      demo.close()
    })
    engine.start()
    const request = randomUUID()
    await engine.execute({ type: 'message.send', thread: id, request, prompt: '대화 이름을 지어줘' })
    await named.promise
    assert.equal(db.run(request).phase, 'done')
    assert.equal(calls.length, 2)
    assert.deepEqual(calls[1], [2, 0])
    assert.equal(db.view('preview').runs.length, 1)
  },
)
