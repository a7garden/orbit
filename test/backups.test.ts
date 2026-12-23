import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
  readFileSync,
  readdirSync,
  statSync,
  symlinkSync,
  existsSync,
  unlinkSync,
} from 'node:fs'
import { Workspace } from '../workspace.ts'
import { backupCommand } from '../server/snapshot-cli.ts'
import { pluginPackage } from '../plugins/records/contract.ts'
import { digest } from '../server/plugin-sdk.ts'

function env(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), 'orbit-backup-'))
  const data = join(home, 'live'),
    dest = join(home, 'archive'),
    next = join(home, 'restored')
  mkdirSync(data)
  mkdirSync(join(data, 'sessions'))
  const db = new Workspace(join(data, 'orbit.sqlite'))
  db.ensureMain()
  t.after(() => {
    db.close()
    rmSync(home, { recursive: true, force: true })
  })
  return { data, dest, db, next }
}
test('snapshots reject running external jobs and missing isolated sessions', async (t) => {
  const { db, data, dest } = env(t)
  db.addProject('A', data)
  const job = db.execute({
    type: 'agent.delegate',
    project: 'A',
    agent: 'codex',
    prompt: 'Review',
    request: crypto.randomUUID(),
  })
  const revision = db.agentJob('A', job).job.revision
  db.execute({ type: 'agent.start', project: 'A', id: job, revision, lease: crypto.randomUUID() })
  await assert.rejects(backupCommand('create', dest, { data }), /외부 작업/)
  db.recoverAgents()
  const thread = db.execute({ type: 'staff.add', name: 'QA', role: 'Review', project: 'A' })
  db.execute({ type: 'preferences.thread', id: thread, patch: { approve: true } })
  const run = db.execute({
    type: 'studio.generate',
    project: 'A',
    thread,
    request: crypto.randomUUID(),
    prompt: 'Test',
  })
  db.execute({ type: 'run.review', id: run, revision: db.run(run).revision, decision: 'approve' })
  db.execute({ type: 'run.cancel', id: run })
  const session = crypto.randomUUID()
  db.bindRun(db.run(run), 'pi:durable:' + session)
  await assert.rejects(backupCommand('create', dest, { data }))
  mkdirSync(join(data, 'sessions', session))
  assert.equal((await backupCommand('create', dest, { data })).sessions, 1)
})
test('backup includes database, rules, releases and SDK history; restore targets a new private root only', async (t) => {
  const { data, dest, db, next } = env(t)
  const session = crypto.randomUUID()
  const dir = join(data, 'sessions', session)
  mkdirSync(dir)
  writeFileSync(join(dir, '.submitted'), '')
  writeFileSync(join(dir, '2026-08-12T02-08-55-100Z_' + session + '.jsonl'), '{"type":"session"}\n')
  db.bind(db.view('offline').threads[0].id, 'pi:' + session)
  db.addProject('A', data)
  const pkg = pluginPackage.parse({
    sdk: 1,
    id: 'sample',
    name: 'Example',
    version: 1,
    agentEdit: false,
    fields: [{ type: 'text', key: 'title', label: 'Title' }],
  })
  db.execute({ type: 'plugin.install', manifest: pkg, approve: digest(pkg), current: 0, project: 'A' })
  const page = db.execute({
    type: 'page.create',
    project: 'A',
    app: pkg.id,
    action: 'entries',
    name: 'Original',
  })
  db.execute({
    type: 'page.apply',
    id: page,
    revision: db.page(page).revision,
    operation: 'add',
    input: { title: 'Saved' },
  })
  const thread = db.execute({ type: 'staff.add', name: 'QA', role: 'Review', project: 'A' })
  db.execute({
    type: 'rule.add',
    project: 'A',
    request: crypto.randomUUID(),
    rule: {
      topic: 'page.created',
      name: 'Check',
      effect: { type: 'bot', thread, approval: false, prompt: 'Check' },
    },
  })
  db.execute({ type: 'preferences.host', patch: { requireApproval: true } })
  db.execute({ type: 'page.create', project: 'A', app: pkg.id, action: 'entries', name: 'Trigger' })
  const pending = db.view('offline').runs.find((run) => run.thread === thread)!
  assert.equal(pending.phase, 'approval')
  assert.equal(pending.isolated, 'event')
  assert.equal(db.rules('A')[0].last, 'approval')
  const job = db.execute({
    type: 'agent.delegate',
    project: 'A',
    agent: 'codex',
    prompt: 'Review',
    request: crypto.randomUUID(),
  })
  const queued = db.agentJob('A', job).job
  for (const file of ['auth.json', 'logs', 'spaces', 'staff']) writeFileSync(join(data, file), 'excluded')
  const result = await backupCommand('create', dest, { data })
  assert.deepEqual(readdirSync(dest).sort(), ['manifest.json', 'orbit.sqlite', 'sessions'])
  assert.deepEqual(await backupCommand('verify', dest, {}), result)
  assert.equal(statSync(dest).mode & 0o777, 0o700)
  assert.equal(result.sessions, 1)
  await assert.rejects(backupCommand('restore', dest, { data, approve: result.digest }), /새 폴더/)
  await assert.rejects(backupCommand('restore', dest, { data: next, approve: 'stale' }), /digest/)
  assert.equal(existsSync(next), false)
  await backupCommand('restore', dest, { data: next, approve: result.digest })
  assert.equal(statSync(join(next, 'orbit.sqlite')).mode & 0o777, 0o600)
  const restored = new Workspace(join(next, 'orbit.sqlite'))
  try {
    assert.deepEqual(restored.page(page), db.page(page))
    assert.deepEqual(
      restored.rules('A').map((r) => r.rule),
      db.rules('A').map((r) => r.rule),
    )
    assert.equal(restored.rules('A')[0].enabled, false)
    assert.equal(restored.run(pending.id).phase, 'cancelled')
    assert.equal(restored.rules('A')[0].last, 'cancelled')
    assert.equal(restored.agentJob('A', job).job.phase, 'cancelled')
    assert.notEqual(restored.agentJob('A', job).job.revision, queued.revision)
    assert.equal(db.agentJob('A', job).job.phase, 'queued')
    assert.equal(db.run(pending.id).phase, 'approval')
    assert.notEqual(restored.rules('A')[0].revision, db.rules('A')[0].revision)
    assert.equal(restored.plugins('A')[0].digest, digest(pkg))
    assert.equal(Object.hasOwn(restored.view('offline').threads[0], 'session'), false)
    assert.equal(restored.target(restored.view('offline').threads[0].id).session, 'pi:' + session)
  } finally {
    restored.close()
  }
})
test('host lock, running turns, symlinks, corrupt data and malicious paths fail without publishing', async (t) => {
  const { data, dest, db, next } = env(t)
  const lock = new DatabaseSync(join(data, 'host.lock'))
  lock.exec('BEGIN EXCLUSIVE')
  try {
    await assert.rejects(backupCommand('create', dest, { data }), /중지/)
  } finally {
    lock.close()
  }
  const pending = db.execute({
    type: 'message.send',
    thread: db.view('offline').threads[0].id,
    prompt: 'pending',
    request: crypto.randomUUID(),
  })
  await assert.rejects(backupCommand('create', dest, { data }), /실행/)
  db.execute({ type: 'run.cancel', id: pending })
  const session = join(data, 'sessions', crypto.randomUUID())
  symlinkSync(data, session)
  await assert.rejects(backupCommand('create', dest, { data }))
  assert.equal(existsSync(dest), false)
  unlinkSync(session)
  const { digest } = await backupCommand('create', dest, { data })
  const file = join(dest, 'manifest.json'),
    raw = readFileSync(file)
  const bad = JSON.parse(raw.toString())
  bad.files[0].path = '../outside'
  writeFileSync(file, JSON.stringify(bad))
  await assert.rejects(backupCommand('verify', dest, {}))
  writeFileSync(file, raw)
  writeFileSync(join(dest, 'orbit.sqlite'), 'damaged')
  await assert.rejects(backupCommand('restore', dest, { data: next, approve: digest }))
  assert.equal(existsSync(next), false)
  assert.equal(readdirSync(data).includes('auth.json'), false)
})
