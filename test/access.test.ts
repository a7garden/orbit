import { test } from 'node:test'
import assert from 'node:assert/strict'
import { allowOrigin, tailnetFrom } from '../server/access.ts'
import { terminalText } from '../server/console.ts'
import { webURL } from '../server/browser.ts'
import { agentInput, browserInput } from '../shared/browser.ts'
import { permissions } from '../server/tools.ts'

test('Mac access distinguishes missing grants from unknown status and requires both booleans', () => {
  for (const accessibility of [true, false])
    for (const screen_recording of [true, false]) {
      assert.deepEqual(permissions({ accessibility, screen_recording }), {
        accessibility,
        screen: screen_recording,
        cuaReady: accessibility && screen_recording,
      })
    }
  for (const data of [null, {}, { accessibility: 'true', screen_recording: 1 }]) {
    assert.deepEqual(permissions(data), { accessibility: null, screen: null, cuaReady: false })
  }
})

test('Serve is off by default and locks HTTP, events and socket origins to one identity', () => {
  const local = '127.0.0.1:47821'
  const host = 'machine.private.ts.net:8443'
  const login = 'owner@example.invalid'
  const config = tailnetFrom({ ORBIT_SERVE_HOST: host, ORBIT_SERVE_LOGIN: login })
  const req = { host, 'tailscale-user-login': login, 'x-forwarded-proto': 'https', origin: 'https://' + host }
  assert.equal(allowOrigin(local, req), undefined)
  assert.equal(allowOrigin(local, req, config, true), 'wss://' + host)
  assert.equal(allowOrigin(local, new Headers(req), config), 'wss://' + host)
  assert.equal(allowOrigin(local, { ...req, 'tailscale-user-login': 'other' }, config), undefined)
  assert.equal(allowOrigin(local, { ...req, origin: 'https://other.example' }, config, true), undefined)
  assert.equal(allowOrigin(local, { ...req, 'x-forwarded-proto': 'http' }, config), undefined)
  assert.equal(allowOrigin(local, { host: local, 'x-forwarded-for': '100.64.0.1' }, config), undefined)
  assert.equal(allowOrigin(local, { host: local }, config, true), undefined)
  assert.throws(() => tailnetFrom({ ORBIT_SERVE_HOST: host }))
})

test('PTY display removes control escapes; browser tools expose only scoped actions', () => {
  assert.equal(terminalText('a\x1b[2J\nhello\r'), 'a[2J\nhello')
  assert.equal(webURL('http://127.0.0.1:9000'), 'http://127.0.0.1:9000/')
  assert.throws(() => webURL('file:///test'))
  assert.throws(() => webURL('javascript:void(0)'))
  for (const action of ['release', 'take']) assert.equal(browserInput.safeParse({ action }).success, false)
  assert.equal(agentInput.safeParse({ action: 'type', text: 'hello' }).success, false)
  assert.equal(agentInput.safeParse({ action: 'navigate', url: 'https://example.org' }).success, false)
  assert.equal(agentInput.safeParse({ action: 'click', role: 'button', name: 'Test' }).success, true)
})
