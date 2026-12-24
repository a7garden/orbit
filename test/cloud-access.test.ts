import assert from 'node:assert/strict'
import { test } from 'node:test'
import { generateKeyPair, SignJWT } from 'jose'
import { authorizedOrigin, type CloudAccess } from '../server/cloud-access.ts'

test('Access verifies owner, app, issuer and expiry before serving HTTP, events or socket upgrades', async () => {
  const { privateKey, publicKey } = await generateKeyPair('RS256')
  const cloud: CloudAccess = {
    host: 'orbit.a7garden.com',
    team: 'test.cloudflareaccess.com',
    email: 'owner@example.com',
    audience: 'a'.repeat(64),
    keys: async () => publicKey,
  }
  const local = '127.0.0.1:47821'
  const origin = 'https://' + cloud.host
  const headers = {
    host: cloud.host,
    'x-forwarded-proto': 'https',
    'cf-access-authenticated-user-email': cloud.email,
  }
  const issue = (patch: Record<string, unknown> = {}) =>
    new SignJWT({
      email: cloud.email,
      aud: [cloud.audience],
      iss: 'https://' + cloud.team,
      sub: 'user',
      exp: Math.floor(Date.now() / 1000) + 60,
      ...patch,
    })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuedAt()
      .sign(privateKey)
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
