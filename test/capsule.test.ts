import { test } from 'node:test'
import assert from 'node:assert/strict'
import { capsuleLayout, showRun, type Selection } from '../plugins/threads/capsule-state.ts'

const closed: Selection = { page: null, decision: '' }
const run = { detail: true }
const queue = { detail: true, summary: '2' }
const tasks = { detail: true, summary: '1/3' }
const attention = { detail: true, summary: '1' }

test('idle is silent; running has one face with queue and task shortcuts', () => {
  assert.equal(capsuleLayout({}, closed, '').key, undefined)
  const model = capsuleLayout({ queue, tasks, run }, closed, '')
  assert.equal(model.key, 'run')
  assert.deepEqual(model.shortcuts, ['queue', 'tasks'])
  assert.equal(model.page, null)
  assert.equal(capsuleLayout({ tasks, queue, run }, { ...closed, page: 'queue' }, '').key, 'queue')
  assert.equal(capsuleLayout({ tasks, run }, { ...closed, page: 'queue' }, '').key, 'run')
})

test('a new question or approval opens once and does not fight deliberate collapse', () => {
  const faces = { run, queue, attention, transfer: {} }
  const first = capsuleLayout(faces, { ...closed, page: 'queue' }, 'q1')
  assert.equal(first.page, 'attention')
  const folded: Selection = { page: null, decision: 'q1' }
  assert.equal(capsuleLayout(faces, folded, 'q1').page, null)
  assert.equal(capsuleLayout(faces, folded, 'q1').key, 'attention')
  assert.equal(capsuleLayout(faces, folded, 'q1:q2').page, 'attention')
  assert.equal(capsuleLayout({ queue, run }, { page: 'attention', decision: 'q1' }, '').key, 'run')
})

test('connection failure covers but does not discard the pending panel', () => {
  const selected: Selection = { page: 'attention', decision: 'q' }
  for (const issue of [{ connection: run }, { error: run }]) {
    const down = capsuleLayout({ ...issue, attention, queue }, selected, 'q')
    assert.equal(down.page, null)
    assert.equal(down.primary, Object.keys(issue)[0])
    assert.equal(down.retained, 'attention')
    assert.deepEqual(down.shortcuts, [])
    assert.equal(
      capsuleLayout({ attention, queue }, { ...selected, page: down.retained }, 'q').page,
      'attention',
    )
  }
})

test('normal completion expires, uncertain results stay visible and a scheduled run has a dedicated face', () => {
  assert.equal(showRun({ phase: 'done', finished: 1000 }, 5999), true)
  assert.equal(showRun({ phase: 'done', finished: 1000 }, 6000), false)
  for (const phase of ['failed', 'uncertain', 'starting', 'running'] as const)
    assert.equal(showRun({ phase, finished: null }, 99999), true)
  assert.equal(showRun({ phase: 'queued', finished: null, resume_at: 5000 }, 0), false)
  assert.equal(showRun({ phase: 'queued', finished: null }, 0), true)
  assert.equal(capsuleLayout({ resume: run, queue }, closed, '').key, 'resume')
})
