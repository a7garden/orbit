import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, realpathSync, rmSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir, homedir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { Workspace } from '../workspace.ts'
import { Engine } from '../server/engine.ts'
import { command } from '../shared/model.ts'
import { inventory } from '../server/chat-cli.ts'
import type { AgentRuntime } from '../server/runtime.ts'

function fixture(t: TestContext) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'orbit-cli-')))
  const old = process.env.HOME
  const db = new Workspace(join(home, 'orbit.sqlite'))
  const engine = new Engine(db, home, {} as AgentRuntime)
  t.after(async () => {
    await engine.close()
    db.close()
    if (old) process.env.HOME = old
    else delete process.env.HOME
    rmSync(home, { recursive: true, force: true })
  })
  process.env.HOME = home
  assert.equal(homedir(), home)
  const bin = join(home, '.local/bin')
  mkdirSync(bin, { recursive: true })
  const install = (script: string) => writeFileSync(join(bin, 'pi'), '#!/bin/sh\n' + script, { mode: 0o700 })
  install('printf "%s\\n" "$*"; /bin/cat')
  db.ensureMain()
  const thread = db.view('pi').threads[0].id
  const send = (prompt: string) => db.execute({ type: 'message.send', thread, prompt, request: randomUUID() })
  db.execute({ type: 'preferences.host', patch: { engine: 'pi', computer: 'agent', onboarded: true } })
  return { engine, db, thread, send, install, bin, home }
}
test('shared setup and bot overrides persist; reject arbitrary executables and disabled native actions', (t) => {
  const { db, home } = fixture(t)
  const id = db.execute(
    command.parse({
      type: 'staff.add',
      name: 'Tester',
      role: 'Test',
      project: null,
      engine: 'orbit',
      computer: 'off',
    }),
  )
  const other = new Workspace(join(home, 'orbit.sqlite'))
  try {
    assert.equal(other.policy().onboarded, true)
    assert.equal(other.policy().engine, 'pi')
    assert.equal(other.effective(other.target(id)).engine, 'orbit')
    assert.throws(() =>
      other.execute({
        type: 'message.send',
        thread: id,
        prompt: 'x',
        nativeApp: 'Notes',
        request: randomUUID(),
      }),
    )
    assert.throws(() => command.parse({ type: 'preferences.host', patch: { engine: '/bin/sh' } }))
  } finally {
    other.close()
  }
})
test('CLI receives stdin, bounded history and no Pi session; restrictions fail closed', async (t) => {
  const { engine, db, thread, send } = fixture(t)
  const first = send('--flag $(echo nope)')
  engine.tick()
  await engine.settle()
  assert.equal(db.run(first).phase, 'done')
  assert.match(db.run(first).result!, /^--print --no-session\n/)
  assert.ok(db.run(first).result!.includes('$(echo nope)'))
  assert.equal(db.target(thread).session, null)
  const next = send('continue')
  engine.tick()
  await engine.settle()
  assert.match(db.run(next).result!, /사용자: --flag/)
  db.execute({ type: 'preferences.host', patch: { tools: ['read'] } })
  const denied = send('restricted')
  engine.tick()
  await engine.settle()
  assert.equal(db.run(denied).phase, 'failed')
})
test('native skill requires detection and approval, and a changed driver invalidates review', async (t) => {
  const { engine, db, thread, home, bin } = fixture(t)
  const native = {
    type: 'message.send',
    thread,
    request: randomUUID(),
    prompt: 'read',
    nativeApp: 'Notes',
  } as const
  engine.tools = { cua: null, chrome: false, ...inventory() }
  await assert.rejects(engine.execute(native), /Geist/)
  const dir = join(home, '.pi/agent/skills/geist')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'SKILL.md'), 'skill')
  writeFileSync(join(bin, 'geist'), '#!/bin/sh\nexit 0', { mode: 0o700 })
  engine.tools = { cua: null, chrome: false, ...inventory() }
  const id = await engine.execute(native)
  const run = db.run(id)
  assert.equal(run.phase, 'approval')
  assert.match(run.context, /Geist/)
  assert.doesNotMatch(run.context, /cua-driver/)
  db.execute({ type: 'preferences.host', patch: { computer: 'cua' } })
  assert.throws(() => db.execute({ type: 'run.review', decision: 'approve', revision: run.revision, id }))
})
test('CLI stop cancels the owned process and does not dispatch a Pi worker', async (t) => {
  const { engine, db, send, install } = fixture(t)
  install('exec /bin/sleep 60')
  const id = send('wait')
  engine.tick()
  assert.equal(db.run(id).phase, 'running')
  await engine.execute({ type: 'run.cancel', id })
  assert.equal(db.run(id).phase, 'cancelled')
})
