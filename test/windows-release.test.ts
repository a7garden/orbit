import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
const { newer, latestTag } = createRequire(import.meta.url)('../windows/release.cjs')

test('Windows reads the public release without a login and reports missing metadata', async () => {
  const tag = await latestTag(async (url: string, init: RequestInit) => {
    assert.equal(url, 'https://api.github.com/repos/a7garden/orbit/releases/latest')
    assert.equal(init.credentials, 'omit')
    assert.equal(new Headers(init.headers).has('Authorization'), false)
    return Response.json({ tag_name: 'windows-v0.6.11' })
  })
  assert.equal(newer('0.6.4', tag), true)
  await assert.rejects(latestTag(async () => new Response(null, { status: 403 })))
  await assert.rejects(latestTag(async () => Response.json({})))
})

test('Windows update checks compare numeric versions and reject foreign tags', () => {
  assert.equal(newer('0.6.9', 'windows-v0.6.10'), true)
  assert.equal(newer('0.6.9', 'windows-v0.6.9'), false)
  assert.equal(newer('1.0.0', 'windows-v0.6.11'), false)
  for (const tag of ['v0.7.0', 'windows-v1.2.3-beta', 'windows-v0.6.10/other'])
    assert.throws(() => newer('0.6.9', tag))
})
