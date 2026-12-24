import test from 'node:test'
import assert from 'node:assert/strict'
import { CodexStream, cliFailure } from '../server/codex-stream.ts'
import { confirmDelivery } from '../web/delivery.ts'

const send = { type: 'message.send', request: 'request', thread: 'target', prompt: '작업' } as const
test('lost delivery is checked by request and thread without replaying a write', async () => {
  const row = { id: send.request, thread: send.thread, prompt: send.prompt }
  for (const candidate of [
    row,
    { ...row, id: 'other' },
    { ...row, thread: 'other' },
    { ...row, prompt: 'other' },
  ]) {
    const delivered = await confirmDelivery(send, async (url, init) => {
      assert.equal(init?.method ?? 'GET', 'GET')
      assert.equal(String(url), '/api/state?thread=target&focus=request&limit=1')
      return Response.json({ runs: [candidate] })
    })
    assert.equal(delivered, candidate === row)
  }
  assert.equal(
    await confirmDelivery(send, async () => {
      throw Error('offline')
    }),
    false,
  )
  assert.equal(await confirmDelivery(send, async () => new Response('', { status: 502 })), false)
})

test('Codex publishes tool state and only the final agent message, never raw CLI content', () => {
  const events: unknown[] = []
  const stream = new CodexStream(
    (text, replace) => events.push({ text, replace }),
    (event) => events.push(event),
  )
  const wire = [
    { type: 'thread.started', thread_id: 'private' },
    { type: 'item.completed', item: { type: 'agent_message', text: '확인 중' } },
    { type: 'item.started', item: { type: 'command_execution', id: 'cmd', command: 'private' } },
    {
      type: 'item.completed',
      item: { type: 'command_execution', id: 'cmd', exit_code: 1, aggregated_output: 'private' },
    },
    { type: 'item.completed', item: { type: 'reasoning', text: 'private' } },
    { type: 'item.completed', item: { type: 'agent_message', text: '완료' } },
    { type: 'turn.completed' },
  ]
    .map((event) => JSON.stringify(event))
    .join('\r\n')
  for (const c of wire) stream.write(c)
  assert.equal(stream.finish(), '완료')
  assert.deepEqual(events, [
    { text: '확인 중', replace: false },
    { type: 'tool_execution_start', toolCallId: 'cmd', toolName: 'shell' },
    { type: 'tool_execution_end', toolCallId: 'cmd', isError: true },
    { text: '완료', replace: true },
  ])
})

test('Codex rejects an unfinished reply and strips provider errors', () => {
  const stream = new CodexStream(
    () => {},
    () => {},
  )
  stream.write('{"type":"item.completed","item":{"type":"agent_message","text":"partial"}}\n')
  assert.throws(() => stream.finish(), /완료된 응답/)
  assert.throws(
    () => stream.write('{"type":"turn.failed","error":{"message":"401 private"}}\n'),
    (error) =>
      error instanceof Error && error.message.includes('로그인') && !error.message.includes('private'),
  )
  for (const detail of ['429', 'unexpected argument', 'ENOTFOUND', 'EACCES']) {
    const message = cliFailure(detail + ' private')
    assert.ok(message && !message.includes('private'))
  }
  assert.equal(cliFailure('unclassified private'), undefined)
})
