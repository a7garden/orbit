import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LiveTurn } from '../server/progress.ts'
import { readTasks } from '../shared/tasks.ts'
import { providerUsage } from '../shared/usage.ts'
import { projectResume, windowTargets } from '../shared/layout.ts'
import type { View } from '../shared/model.ts'

test('task dock follows the latest public checklist across tool calls, never tool data or code samples', () => {
  const turn = new LiveTurn('t')
  const update = (delta: string) =>
    turn.accept({ type: 'message_update', assistantMessageEvent: { type: 'text_delta', delta } })
  update('```md\n[작업 목록]\n- [x] sample\n```\n')
  assert.equal(turn.current().tasks, undefined)
  update('[작업 목록]\n- [x] one\n- [>] two\n- [ ] three')
  turn.accept({ type: 'tool_execution_start', toolName: 'read' })
  turn.accept({ type: 'message_start', message: { role: 'assistant' } })
  assert.deepEqual(
    turn.current().tasks?.map((t) => t.status),
    ['done', 'running', 'pending'],
  )
  update('[작업 목록]\n- [!] two\n- [-] three\n```orbit-ui\n[작업 목록]\n- [x] private')
  assert.deepEqual(
    turn.current().tasks?.map((t) => t.status),
    ['failed', 'skipped'],
  )
  turn.close()
})
test('plain lists do not create tasks and the dock is bounded', () => {
  assert.deepEqual(readTasks('- [x] example'), [])
  assert.equal(readTasks('TODO:\n' + '- [ ] item\n'.repeat(80)).length, 32)
})
test('provider tokens stay separate from reported Codex limits and expired windows', () => {
  const data = {
    threads: [{ id: 'a' }],
    usage: {
      a: {
        models: {
          'anthropic/x': { total: 5, input: 3, output: 2 },
          'anthropic/y': { total: 2, input: 1, output: 1 },
        },
      },
    },
    quota: {
      at: 1,
      windows: [
        { minutes: 300, used: 50, resetAt: 9 },
        { minutes: 10080, used: 30, resetAt: 12 },
      ],
    },
  } as unknown as View
  assert.deepEqual(
    providerUsage(data, 9).map((g) => [g.id, g.windows.length, g.total]),
    [
      ['openai-codex', 1, 0],
      ['anthropic', 0, 7],
    ],
  )
  assert.deepEqual(
    providerUsage(data, 12).map((g) => g.id),
    ['anthropic'],
  )
})
test('project reentry restores open focus, ignoring stale, foreign or closed destinations', () => {
  const targets = windowTargets({
    projects: [{ id: 'A' }, { id: 'B' }],
    threads: [{ project: 'A', id: 'c', name: 'one' }],
  } as View)
  const order = ['thread/c', 'project/B', 'project/A']
  assert.equal(projectResume('A', targets, order, { focus: 'thread/c' })?.id, 'c')
  assert.equal(projectResume('A', targets, order, { focus: 'project/B' })?.id, 'A')
  assert.equal(projectResume('A', targets, ['project/B'], { focus: 'thread/c' })?.id, 'A')
  assert.equal(projectResume('A', targets, null, 42)?.id, 'A')
})
