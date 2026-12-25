import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readTasks, taskBlocks, withoutTasks, taskPreview, taskProgress } from '../shared/tasks.ts'
import { groupTools } from '../web/tool-groups.ts'
import { moved, hintDelay } from '../web/hint-intent.ts'
import type { ToolActivity } from '../shared/model.ts'

test('all public plan revisions fold in the stream without removing surrounding prose or code examples', () => {
  const sample = '~~~md\n[작업 목록]\n- [x] example\n~~~'
  const text =
    sample +
    '\n\nfirst\n[작업 목록]\n- [>] 진행 · 분석\n- [ ] review\n\nsecond\n## TODO:\r\n* [x] 분석\r\n* [-] review\r\n\r\nresult'
  assert.equal(taskBlocks(text).length, 2)
  assert.equal(withoutTasks(text, taskBlocks(text, true)), sample + '\n\nfirst\n\n\nsecond\n\n\r\nresult')
  const tasks = readTasks(text)
  assert.deepEqual(tasks, [
    { label: '분석', status: 'done' },
    { label: 'review', status: 'skipped' },
  ])
  assert.equal(taskProgress(tasks), '2/2')
  assert.equal(taskPreview('[작업 목록]\n- [!] 확인\n- [ ] 수정'), '확인 · 수정')
  assert.equal(taskPreview('TODO:\n- [x] task\n\nresult'), 'result')
})

test('partial task syntax is transient and never consumes stored prose or an ordinary checklist', () => {
  const show = (s: string) => withoutTasks(s, taskBlocks(s, true))
  for (const tail of ['', '\n', '\n-', '\n- [', '\n- [>', '\n- [>] ', '\n- [>] 진행 · 검토\n- [']) {
    assert.equal(show('before\n[작업 목록]' + tail), 'before')
  }
  for (const text of [
    'TODO:\n- use a separate page',
    '- [x] regular task',
    '    [작업 목록]\n    - [x] example',
    '[작업 목록]\n- [!]',
    '~~~text\n~~~more\nTODO:\n- [x] example\n~~~',
  ]) {
    assert.equal(withoutTasks(text, taskBlocks(text)), text)
  }
  assert.equal(readTasks('TODO:\n- [>] 진행 · 승인 요청')[0].label, '승인 요청')
})

test('tool disclosure only groups consecutive equivalent calls and keeps active calls and tests distinct', () => {
  const call = (
    sequence: number,
    state: ToolActivity['state'] = 'ended',
    testRunner?: string,
  ): ToolActivity => ({ name: 'bash', sequence, state, testRunner })
  const calls = [
    call(1),
    call(2),
    call(4),
    call(5, 'active'),
    call(6, 'active'),
    call(7, 'error'),
    call(8, 'ended', 'vitest'),
    call(9, 'ended', 'vitest'),
    call(10, 'interrupted'),
  ]
  assert.deepEqual(
    groupTools(calls).map((x) => [x.sequence, x.count]),
    [
      [1, 2],
      [4, 1],
      [5, 1],
      [6, 1],
      [7, 1],
      [8, 1],
      [9, 1],
      [10, 1],
    ],
  )
  assert.equal('count' in calls[0], false)
})

test('hover intent tolerates a small tremor but not travelling across rows, with a longer dwell for previews', () => {
  const start = { x: 0, y: 0 }
  assert.equal(moved(start, { x: 3, y: 4 }), false)
  assert.equal(moved(start, { x: -4, y: 4 }), true)
  assert.ok(hintDelay(false, false) >= 650)
  assert.ok(hintDelay(false, true) > hintDelay(false, false))
  assert.ok(hintDelay(true, true) < hintDelay(false, false))
})
