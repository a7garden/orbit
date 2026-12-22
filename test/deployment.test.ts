import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Workspace } from '../workspace.ts'
import { Engine } from '../server/engine.ts'
import { Deployment } from '../server/deployment.ts'
import { command } from '../shared/model.ts'

test('a rollout freezes commands and queue claims, notifies clients and hides the unverified release', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'orbit-drain-'))
  const release = { revision: 'a'.repeat(40), version: '0.6.0' }
  writeFileSync(join(root, 'release.json'), JSON.stringify(release))
  const deployment = new Deployment(root, root)
  const db = new Workspace(':memory:')
  const events = new EventTarget()
  const monitor = deployment.listen(root, events)
  const thread = db.execute({ type: 'staff.add', name: 'A', role: 'Test', project: null })
  const engine = new Engine(
    db,
    root,
    {
      async open() {
        return randomUUID()
      },
      async send() {},
      async read() {
        throw Error('unexpected')
      },
      async stop() {
        return false
      },
    },
    () => {},
    false,
    undefined,
    deployment,
  )
  t.after(async () => {
    monitor.close()
    await engine.close()
    db.close()
    rmSync(root, { recursive: true, force: true })
  })
  const id = await engine.execute(
    command.parse({ type: 'message.send', thread, prompt: 'Test', request: randomUUID() }),
  )
  const signal = Promise.withResolvers<void>()
  events.addEventListener('change', () => signal.resolve(), { once: true })
  writeFileSync(deployment.file, 'test')
  await signal.promise
  engine.tick()
  assert.equal(db.run(id).phase, 'queued')
  assert.equal(engine.rollout().held, true)
  assert.deepEqual(engine.rollout().release, release)
  assert.equal(engine.view().release, undefined)
  await assert.rejects(engine.execute({ type: 'thread.pause', id: thread, paused: true }), /업데이트/)
  unlinkSync(deployment.file)
  assert.deepEqual(engine.view().release, release)
  engine.tick()
  assert.equal(engine.rollout().working, true)
  await engine.settle()
  assert.equal(db.run(id).phase, 'running')
})

test('reject invalid release files instead of triggering client reloads', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'orbit-release-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  assert.equal(new Deployment(root, root).release, undefined)
  writeFileSync(join(root, 'release.json'), JSON.stringify({ version: '0.6.0', revision: 'main' }))
  assert.throws(() => new Deployment(root, root), /배포/)
})
