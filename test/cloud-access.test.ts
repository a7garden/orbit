import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cloudFixture } from './cloud-fixture.ts'
import { authorizedOrigin } from '../server/cloud-access.ts'

test('Access verifies owner, app, issuer and expiry before serving HTTP, events or socket upgrades', async () => {
  const { local, cloud, origin, headers, issue } = await cloudFixture()
  const req = { ...headers, 'cf-access-jwt-assertion': await issue() }
  const expected = 'wss://' + cloud.host
  assert.equal(await authorizedOrigin(local, new Headers(req), undefined, cloud), expected)
  assert.equal(await authorizedOrigin(local, { ...req, origin }, undefined, cloud, true), expected)
  assert.equal(await authorizedOrigin(local, req, undefined, cloud, true), undefined)
  assert.equal(await authorizedOrigin(local, req), undefined)
  assert.equal(await authorizedOrigin(local, headers, undefined, cloud), undefined)
  for (const patch of [
    { email: 'other@example.com' },
    { aud: 'another-app' },
    { iss: 'https://other.example' },
    { exp: 1 },
  ]) {
    assert.equal(
      await authorizedOrigin(
        local,
        { ...req, 'cf-access-jwt-assertion': await issue(patch) },
        undefined,
        cloud,
      ),
      undefined,
    )
  }
  for (const patch of [
    { origin: 'https://other.example' },
    { 'x-forwarded-proto': 'http' },
    { 'cf-access-jwt-assertion': 'bad' },
    { host: local },
    { 'sec-fetch-site': 'cross-site' },
  ]) {
    assert.equal(await authorizedOrigin(local, { ...req, ...patch }, undefined, cloud), undefined)
  }
  const landing = {
    ...req,
    'sec-fetch-site': 'cross-site',
    'sec-fetch-mode': 'navigate',
    'sec-fetch-dest': 'document',
  }
  assert.equal(await authorizedOrigin(local, landing, undefined, cloud), undefined)
  assert.equal(await authorizedOrigin(local, landing, undefined, cloud, false, true), expected)
})
