import test from 'node:test'
import assert from 'node:assert/strict'
import { catalogFrom } from '../server/pi-catalog.ts'

test('an empty Pi installation does not display an SDK placeholder as a configured model', () => {
  assert.equal(
    catalogFrom({ model: { provider: 'unknown', id: 'unknown' }, models: [], commands: [] }).defaultModel,
    '',
  )
})
import { deviceInteraction, loginProvider } from '../server/pi-login.ts'

test('Pi login only offers fixed device flows and rejects unexpected verification pages', async () => {
  const controller = new AbortController()
  const challenges: unknown[] = []
  const flow = deviceInteraction('openai-codex', controller.signal, (c) => challenges.push(c))
  assert.equal(loginProvider('__proto__'), false)
  assert.equal(
    await flow.prompt({
      type: 'select',
      message: '',
      options: [{ id: 'device_code', label: 'Device code' }],
    }),
    'device_code',
  )
  const challenge = {
    type: 'device_code',
    verificationUri: 'https://auth.openai.com/codex/device',
    userCode: 'TEST-ONLY',
  } as const
  flow.notify(challenge)
  assert.deepEqual(challenges, [{ url: challenge.verificationUri, code: 'TEST-ONLY' }])
  assert.throws(() => flow.notify({ ...challenge, verificationUri: 'https://example.org/' }))
  controller.abort()
  flow.notify(challenge)
  assert.equal(challenges.length, 1)
})
