import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
const { newer } = createRequire(import.meta.url)('../windows/release.cjs')
test('Windows update checks compare numeric versions and reject foreign tags', () => {
  assert.equal(newer('0.6.9', 'windows-v0.6.10'), true)
  assert.equal(newer('0.6.9', 'windows-v0.6.9'), false)
  assert.equal(newer('1.0.0', 'windows-v0.6.11'), false)
  for (const tag of ['v0.7.0', 'windows-v1.2.3-beta', 'windows-v0.6.10/other'])
    assert.throws(() => newer('0.6.9', tag))
})
