import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rankSignals, threadSignals, sessionBucket, tabStatuses, workGroup } from '../shared/sidebar.ts'
import type { View } from '../shared/model.ts'

test('collapsed faces prioritize approval and unread over simultaneous work and preserve sidebar order within a tier', () => {
  const state = {
    runs: [
      { thread: 'a', phase: 'running' },
      { thread: 'b', phase: 'done', unread: 1 },
      { thread: 'c', phase: 'approval' },
      { thread: 'd', phase: 'running' },
      { thread: 'd', phase: 'done', offers: [{ status: 'pending' }] },
      { thread: 'b', phase: 'running' },
      { thread: 'c', phase: 'done', unread: 1 },
    ],
  } as unknown as View
  const signals = threadSignals(state)
  const saved = ['a', 'b', 'd', 'idle', 'c'].map((id) => ({ id, signal: signals.get(id) ?? ('' as const) }))
  assert.deepEqual(
    rankSignals(saved).map((r) => r.id),
    ['d', 'c', 'b', 'a', 'idle'],
  )
  assert.deepEqual(
    saved.map((r) => r.id),
    ['a', 'b', 'd', 'idle', 'c'],
  )
})
test('a prior failed turn clears after recovery; only the latest failure keeps its ring', () => {
  const state = {
    latest: [
      { thread: 'a', phase: 'done' },
      { thread: 'b', phase: 'uncertain' },
      { thread: 'c', phase: 'failed' },
    ],
    runs: [{ thread: 'a', phase: 'failed' }],
  } as unknown as View
  assert.deepEqual(
    [...threadSignals(state)],
    [
      ['b', '확인 필요'],
      ['c', '확인 필요'],
    ],
  )
})

test('approval, input and unread are distinct; a queued follow-up cannot hide a question', () => {
  const state = {
    runs: [
      { thread: 'a', phase: 'running' },
      { thread: 'a', phase: 'queued' },
    ],
    questions: [{ thread: 'a', kind: 'select' }],
  } as Pick<View, 'runs' | 'questions'>
  assert.equal(tabStatuses(state).get('a'), '답변 대기')
  assert.equal(threadSignals(state).get('a'), '확인 필요')
  state.questions!.push({ ...state.questions![0], kind: 'tool' })
  for (const questions of [state.questions, state.questions!.toReversed()]) {
    assert.equal(tabStatuses({ ...state, questions }).get('a'), '승인 대기')
  }
  assert.equal(workGroup('답변 대기', '읽지 않음'), 'needs-you')
  assert.equal(workGroup('완료', '읽지 않음'), 'unread')
  assert.equal(workGroup('완료', ''), 'done')
  assert.equal(workGroup('실행 중', '읽지 않음'), 'running')
})

test('threads reflect open sessions, not the selected conversation or saved history', () => {
  const tabs = new Set(['thread/a', 'thread/b', 'page/c'])
  const group = (phase: View['runs'][number]['phase'] | undefined, status = '') =>
    sessionBucket(tabs, 'a', phase, status)
  assert.equal(group(undefined), 'active')
  for (const p of ['approval', 'queued', 'starting', 'running'] as const) assert.equal(group(p), 'active')
  assert.equal(group('done'), 'done')
  assert.equal(group('done', '대기 중'), 'active')
  for (const p of ['cancelled', 'failed', 'rejected', 'uncertain'] as const) assert.equal(group(p), null)
  tabs.delete('thread/a')
  assert.equal(group('done'), null)
  assert.equal(group('running', '실행 중'), null)
  assert.equal(sessionBucket(tabs, 'b', 'done', ''), 'done')
  assert.equal(sessionBucket(tabs, 'c', undefined, ''), null)
})
