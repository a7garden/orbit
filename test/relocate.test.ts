import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { LocalPi } from '../server/local-pi.ts'

test('relocating rewrites the durable identity marker of each conversation and nothing else', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'orbit-relocate-'))
  const runtime = new LocalPi(dir)
  t.after(() => {
    void runtime.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const first = await runtime.open()
  const second = await runtime.open()
  const marker = (session: string) => join(dir, session.slice('pi:durable:'.length), '.submitted')
  writeFileSync(marker(first), JSON.stringify({ id: 'root', cwd: '/old', restricted: false }), {
    mode: 0o600,
  })
  writeFileSync(marker(second), 'not ours', { mode: 0o600 })
  runtime.relocate(
    [first, second, 'pi:not-durable', 'pi:durable:00000000-0000-4000-8000-000000000000'],
    '/new',
  )
  assert.deepEqual(JSON.parse(readFileSync(marker(first), 'utf8')), {
    id: 'root',
    cwd: '/new',
    restricted: false,
  })
  assert.equal(readFileSync(marker(second), 'utf8'), 'not ours')
})
