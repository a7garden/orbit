import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { LocalPi } from '../server/local-pi.ts'
import { makePreview } from '../server/preview.ts'

test(
  'a durable steer belongs to one live turn and never opens an idle turn',
  { timeout: 90000 },
  async (t) => {
    const seen = Promise.withResolvers<void>()
    const proceed = Promise.withResolvers<void>()
    const prompts: unknown[] = []
    const preview = await makePreview(async (_, __, last) => {
      prompts.push(last)
      if (prompts.length === 1) {
        seen.resolve()
        await proceed.promise
      }
    })
    const pi = new LocalPi(join(preview.dir, 'sessions'), { preview: preview.env })
    t.after(async () => {
      proceed.resolve()
      await pi.close()
      preview.close()
    })
    const session = await pi.open()
    const run = crypto.randomUUID()
    const request = crypto.randomUUID()
    const ready = Promise.withResolvers<void>()
    await pi.send(session, run, '작업 목록 예시', preview.dir, undefined, false, 0, false, [], undefined, {
      onSteerable: ready.resolve,
    })
    const complete = new Response(pi.progress(run)).text()
    await Promise.all([ready.promise, seen.promise])
    assert.equal(pi.canSteer(run), true)
    assert.equal(await pi.steer('unrelated', request, 'wrong'), false)
    assert.equal(await pi.steer(run, request, 'adjust course'), true)
    proceed.resolve()
    await complete
    assert.equal(pi.canSteer(run), false)
    assert.equal(await pi.steer(run, crypto.randomUUID(), 'too late'), false)
    const result = await pi.read(session)
    assert.equal(result.answers[0]?.requestId, run)
    assert.equal(result.directions?.[0]?.status, 'accepted')
    assert.match(result.directions?.[0]?.priorReply ?? '', /예시 작성/)
    assert.doesNotMatch(result.answers[0].text, /예시 작성/)
    assert.equal(prompts.length, 2)
    assert.match(JSON.stringify(prompts[1]), /adjust course/)
    await pi.send(session, run, '', preview.dir, undefined, false, 0, true, [], undefined, {
      steerRequests: [request],
    })
    await new Response(pi.progress(run)).text()
    const recovered = await pi.read(session)
    assert.deepEqual(recovered.answers, result.answers)
    assert.deepEqual(recovered.directions, result.directions)
    assert.equal(prompts.length, 2)
  },
)
