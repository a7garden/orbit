import assert from 'node:assert/strict'
import test from 'node:test'
import { sampleConnection } from '../web/mobile/sample.ts'
import { mobileAction } from '../web/mobile/bridge.ts'
import { parseWidget } from '../shared/intelligence.ts'

test('a sample session works offline without a bridge, with scoped drafts, one-shot decisions and no replay', async () => {
  const host = sampleConnection()
  const demo = host.sample!
  const approval = demo.snapshot('review').runs[0]
  assert.equal(approval.phase, 'approval')
  assert.equal(demo.snapshot('review').pushReady, false)
  const gallery = demo.snapshot('design').runs[0]
  assert.equal(parseWidget(gallery.result!.split('\n')[3])?.type, 'gallery')
  const review = { type: 'run.review', decision: 'approve', id: approval.id, revision: approval.revision }
  await assert.rejects(mobileAction(host, { ...review, revision: crypto.randomUUID() }))
  await mobileAction(host, review)
  assert.equal(demo.snapshot('review').runs[0].phase, 'done')
  await assert.rejects(mobileAction(host, review))
  const send = { type: 'message.send', thread: 'design', request: crypto.randomUUID(), prompt: 'sample only' }
  await mobileAction(host, send)
  await mobileAction(host, send)
  assert.equal(demo.snapshot('design').runs.length, 2)
  await assert.rejects(mobileAction(host, { type: 'settings.update' }))
  const next = sampleConnection().sample!
  assert.equal(next.snapshot('review').runs[0].phase, 'approval')
  assert.equal(next.snapshot('design').runs.length, 1)
})
