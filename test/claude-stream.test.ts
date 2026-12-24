import assert from 'node:assert/strict'
import test from 'node:test'
import { ClaudeStream } from '../server/claude-stream.ts'
import { LiveTurn } from '../server/progress.ts'

test('Claude JSON chunks: partial text is not replayed; private blocks and nested agents stay hidden', () => {
  const turn = new LiveTurn('test')
  const stream = new ClaudeStream(
    (delta) => turn.accept({ type: 'message_update', assistantMessageEvent: { type: 'text_delta', delta } }),
    (event) => turn.accept(event),
  )
  const block = { type: 'tool_use', name: 'Read', id: 'private-id', input: { path: 'private' } }
  const events = [
    { type: 'system', message: 'private' },
    {
      type: 'stream_event',
      event: { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'private' } },
    },
    {
      type: 'stream_event',
      event: { type: 'content_block_delta', delta: { type: 'text_delta', text: '먼저' } },
    },
    { type: 'stream_event', event: { type: 'content_block_start', content_block: block } },
    { type: 'assistant', message: { content: [{ type: 'text', text: '먼저' }, block] } },
    {
      type: 'assistant',
      parent_tool_use_id: 'private-id',
      message: { content: [{ type: 'text', text: 'private' }] },
    },
    {
      type: 'user',
      message: {
        content: [{ type: 'tool_result', tool_use_id: block.id, content: 'private', is_error: true }],
      },
    },
    { type: 'assistant', message: { content: [{ type: 'text', text: '확인 실패' }] } },
    { type: 'result', subtype: 'success', result: '확인 실패' },
  ]
  for (const char of events.map((e) => JSON.stringify(e)).join('\r\n')) stream.write(char)
  assert.equal(stream.finish(), '확인 실패')
  assert.deepEqual(turn.current(), {
    text: '먼저\n\n확인 실패',
    tool: null,
    actions: 1,
    calls: [{ sequence: 1, name: 'Read', state: 'error' }],
  })
})

test('Claude stream must finish with a successful result, never raw stdout', () => {
  for (const line of [
    '',
    '{"type":"result","subtype":"success","is_error":true,"result":"private"}',
    '{"type":"result","subtype":"error_during_execution","result":"private"}',
  ]) {
    const stream = new ClaudeStream(
      () => assert.fail(),
      () => assert.fail(),
    )
    stream.write(line)
    assert.equal(stream.finish(), '')
  }
})
