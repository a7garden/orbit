import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import test from 'node:test'
import { LiveTurn } from '../server/progress.ts'
import { parseDraft, type Draft } from '../web/markdown-stream.ts'
import { watchProgress } from '../web/progress.ts'

function append(turn: LiveTurn, delta: string) {
  turn.accept({ type: 'message_update', assistantMessageEvent: { type: 'text_delta', delta } })
}

test('reconnect sees the complete public prefix, never a clipped widget or bot payload', async () => {
  for (const kind of ['ui', 'bots']) {
    const turn = new LiveTurn('test')
    const prefix = '시작\n' + '본문'.repeat(20000)
    append(turn, prefix + '\n```orbit-')
    append(turn, kind + '\n' + 'payload'.repeat(10000))
    const reader = turn.stream(true).getReader()
    assert.equal(JSON.parse(new TextDecoder().decode((await reader.read()).value)).text, prefix + '\n')
    await reader.cancel()
    turn.close()
  }
})

test('tool rounds preserve explanations, track parallel calls and keep internal IDs off the wire', () => {
  const turn = new LiveTurn('test')
  append(turn, '확인합니다.')
  for (const toolCallId of ['a', 'b'])
    turn.accept({ type: 'tool_execution_start', toolCallId, toolName: 'read' })
  turn.accept({ type: 'tool_execution_end', toolCallId: 'b' })
  assert.deepEqual(turn.current(), {
    text: '확인합니다.',
    tool: 'read',
    actions: 2,
    calls: [
      { sequence: 1, name: 'read', state: 'active' },
      { sequence: 2, name: 'read', state: 'ended' },
    ],
  })
  turn.accept({ type: 'tool_execution_end', toolCallId: 'a' })
  turn.accept({ type: 'message_start', message: { role: 'assistant' } })
  append(turn, '결과')
  assert.deepEqual(turn.current(), {
    text: '확인합니다.\n\n결과',
    tool: null,
    actions: 2,
    calls: [
      { sequence: 1, name: 'read', state: 'ended' },
      { sequence: 2, name: 'read', state: 'ended' },
    ],
  })
})

test('active calls never age out; unfinished calls become interrupted only on finalization', () => {
  const turn = new LiveTurn('parallel')
  turn.accept({ type: 'tool_execution_start', toolName: 'Bash', toolCallId: 'long' })
  for (let i = 0; i < 12; i++) {
    turn.accept({ type: 'tool_execution_start', toolName: 'Read', toolCallId: String(i) })
    turn.accept({ type: 'tool_execution_end', toolCallId: String(i), isError: i === 0 })
  }
  const live = turn.current()
  assert.equal(live.calls?.length, 9)
  assert.deepEqual(live.calls?.[0], { sequence: 1, name: 'Bash', state: 'active' })
  assert.equal(live.errors, 1)
  const history = turn.summary(true)
  assert.equal(history?.interrupted, 1)
  assert.deepEqual(history?.calls[0], { sequence: 1, name: 'Bash', state: 'interrupted' })
  assert.equal(history?.errors, 1)
  assert.equal(live.calls?.[0].state, 'active')
})

test('slow readers resume from the last delivered UTF-16 offset; replacement and reconnect start fresh', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const turn = new LiveTurn('test')
  append(turn, '🌱')
  const reader = turn.stream(true).getReader()
  const read = async () => JSON.parse(new TextDecoder().decode((await reader.read()).value))
  append(turn, '가')
  t.mock.timers.tick(120)
  append(turn, '나')
  t.mock.timers.tick(120)
  assert.equal((await read()).text, '🌱')
  assert.deepEqual(await read(), { text: '가나', offset: 2, tool: null, actions: 0 })
  const other = turn.stream(true).getReader()
  assert.equal(JSON.parse(new TextDecoder().decode((await other.read()).value)).text, '🌱가나')
  await other.cancel()
  turn.accept({ type: 'message_start', message: { role: 'assistant' } })
  append(turn, '재시도')
  turn.close()
  assert.deepEqual(await read(), { text: '재시도', tool: null, actions: 0 })
})

test('batched appends are applied in order and a missing offset recovers with a new snapshot', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const frames: string[] = []
  let calls = 0
  const close = watchProgress(
    'id',
    (p) => frames.push(p.text),
    () => {},
    async () => {
      const lines =
        ++calls === 1
          ? [{ text: 'A' }, { offset: 1, text: 'B' }, { offset: 2, text: 'C' }]
          : calls === 2
            ? [{ offset: 6, text: 'wrong' }]
            : [{ text: 'recovered' }]
      return new Response(
        lines.map((line) => JSON.stringify({ ...line, actions: 0, tool: null }) + '\n').join(''),
      )
    },
  )
  await setImmediate()
  for (const ms of [400, 800]) {
    t.mock.timers.tick(ms)
    await setImmediate()
  }
  close()
  assert.deepEqual(frames, ['ABC', 'recovered'])
})

test('streaming Markdown reuses stable blocks and matches a full parse across incomplete tokens', () => {
  const first = parseDraft('# 제목\n\n내용')
  assert.equal(parseDraft(first.source + ' 추가', first).tokens[0], first.tokens[0])
  for (const source of [
    '# 제목\n\n- 첫째\n\n  - 둘째\n\n끝',
    '글\n\n```ts\nconst x = 1\n\nx\n```\n\n끝',
    '[링크][id]\n\n단락\n\n[id]: https://example.org',
    '표\n\nA|B\n--|--\n1|2',
  ]) {
    let draft: Draft | undefined
    for (let i = 1; i <= source.length; i++) {
      const text = source.slice(0, i)
      draft = parseDraft(text, draft)
      assert.deepEqual(draft.tokens, parseDraft(text).tokens)
    }
  }
})
