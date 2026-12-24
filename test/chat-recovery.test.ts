import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import { watchProgress } from '../web/progress.ts'
import { nextMessage } from '../plugins/threads/follow-up.ts'

test('progress waits for a worker, recovers dropped streams and replaces snapshots, then stops', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const frames: string[] = []
  const status: boolean[] = []
  let calls = 0
  let lastSignal: AbortSignal | null | undefined
  const close = watchProgress(
    'sample',
    (p) => frames.push(p.text),
    (value) => status.push(value),
    async (url, init) => {
      assert.equal(url, '/api/progress/sample')
      lastSignal = init?.signal
      calls++
      if (calls === 1) return new Response(null, { status: 204 })
      if (calls === 3) throw Error('disconnected')
      const text = calls === 2 ? '첫' : '첫 답변'
      return new Response(JSON.stringify({ text, tool: null, actions: 0 }) + '\n')
    },
  )
  await setImmediate()
  for (const ms of [400, 800, 1600]) {
    t.mock.timers.tick(ms)
    await setImmediate()
  }
  assert.deepEqual(frames, ['첫', '첫 답변'])
  assert.equal(status.at(-1), false)
  close()
  assert.equal(lastSignal?.aborted, true)
  t.mock.timers.tick(10000)
  assert.equal(calls, 4)
})

test('suggestions use outstanding tasks, the conversation topic or a changed file without copying code', () => {
  assert.match(nextMessage('상태 확인', '[작업 목록]\n- [x] 준비\n- [ ] 화면 검증'), /화면 검증/)
  assert.match(nextMessage('리뷰해', '## 대기열\n\n검증 완료'), /대기열/)
  assert.match(nextMessage('버튼을 수정해 줘', '수정했습니다.'), /버튼/)
  assert.match(nextMessage('수정해', 'Output: `web/chat.tsx`'), /chat\.tsx/)
  assert.equal(nextMessage('검토', '```sh\n## 실행\nerror\n```'), '')
})
