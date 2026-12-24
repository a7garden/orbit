import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rankSignals, threadSignals } from '../shared/sidebar.ts'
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
