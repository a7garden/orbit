import { test } from 'node:test'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { restrictedOptions } from '../server/worker-policy.ts'

test('restricted worker can write its own session but not inspect the workspace, another session or launch tools', (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'orbit-policy-')))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const session = join(dir, 'session')
  mkdirSync(session)
  mkdirSync(join(dir, 'agent'))
  writeFileSync(join(dir, 'orbit.sqlite'), 'private')
  writeFileSync(join(dir, 'project-file'), 'private')
  const env = { HOME: dir, PI_CODING_AGENT_DIR: join(dir, 'agent') }
  const flags = restrictedOptions(session, env)
  const out = spawnSync(
    process.execPath,
    [
      ...flags,
      '--input-type=module',
      '-e',
      `
  import {readFileSync,writeFileSync} from 'node:fs'
  import {execFileSync} from 'node:child_process'
  import assert from 'node:assert/strict'
  writeFileSync('session/state','ok')
  assert.equal(readFileSync('session/state','utf8'),'ok')
  for (const fn of [()=>readFileSync('orbit.sqlite'),()=>readFileSync('project-file'),()=>writeFileSync('outside','no'),()=>execFileSync(process.execPath,['-v'])])
    assert.throws(fn,{code:'ERR_ACCESS_DENIED'})
 `,
    ],
    { env, cwd: dir, encoding: 'utf8', timeout: 5000 },
  )
  assert.equal(out.status, 0, out.stderr)
  assert.throws(() => restrictedOptions(session, { ...env, PI_CODING_AGENT_DIR: '/' }))
})
