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
test('Claude accepts more than 2 MB of discarded wire data and stores only public tool history', async (t) => {
  const { engine, db, bin, home, send } = fixture(t)
  db.execute({ type: 'preferences.host', patch: { engine: 'claude' } })
  writeFileSync(
    join(bin, 'claude'),
    `#!${process.execPath}
process.stdin.resume()
process.stdin.on('end', () => {
  const emit = obj => console.log(JSON.stringify(obj))
  for (let i = 0; i < 12; i++) {
    emit({type:'assistant', message:{id:'msg'+i,content:[{type:'tool_use',name:'Read',id:'private'+i}]}})
    emit({type:'user', message:{content:[{type:'tool_result',tool_use_id:'private'+i,content:'x'.repeat(175000),is_error:i===0}]}})
  }
  emit({type:'result', subtype:'success', result:'완료'})
})
`,
    { mode: 0o700 },
  )
  const id = send('read')
  engine.tick()
  await engine.settle()
  assert.equal(db.run(id).result, '완료')
  const reopened = new Workspace(join(home, 'orbit.sqlite'))
  try {
    const activity = reopened.view('pi').runs.find((run) => run.id === id)?.activity
    assert.deepEqual(reopened.run(id).activity, activity)
    assert.equal(activity?.actions, 12)
    assert.equal(activity?.errors, 1)
    assert.equal(activity?.calls.length, 8)
    assert.doesNotMatch(JSON.stringify(activity), /private|xxx/)
  } finally {
    reopened.close()
  }
})

test(
  'stopping Claude persists interrupted calls without saving the partial answer',
  { timeout: 10000 },
  async (t) => {
    const { engine, db, bin, send } = fixture(t)
    db.execute({ type: 'preferences.host', patch: { engine: 'claude' } })
    writeFileSync(
      join(bin, 'claude'),
      `#!${process.execPath}
process.stdin.resume()
console.log(JSON.stringify({type:'assistant', message:{content:[{type:'text',text:'draft'},{type:'tool_use',id:'secret',name:'Bash'}]}}))
const {port1,port2} = new MessageChannel()
port1.onmessage = () => port2.close()
`,
      { mode: 0o700 },
    )
    const id = send('stop')
    engine.tick()
    const reader = engine.progress(id)!.getReader()
    await reader.read()
    const frame = await reader.read()
    assert.equal(JSON.parse(new TextDecoder().decode(frame.value)).tool, 'Bash')
    await engine.execute({ type: 'run.cancel', id })
    await reader.cancel()
    const run = db.view('pi').runs.find((r) => r.id === id)!
    assert.equal(run.phase, 'cancelled')
    assert.equal(run.result, null)
    assert.deepEqual(run.activity, {
      actions: 1,
      interrupted: 1,
      calls: [{ sequence: 1, name: 'Bash', state: 'interrupted' }],
    })
  },
)

test('Codex resumes only verified sessions without duplicating prior prompts and drops a mismatched identity', async (t) => {
  const { engine, db, thread, send, bin } = fixture(t)
  db.execute({ type: 'preferences.thread', id: thread, patch: { engine: 'codex' } })
  const id = randomUUID(),
    other = randomUUID()
  writeFileSync(
    join(bin, 'codex'),
    `#!${process.execPath}
  let prompt=''
  process.stdin.on('data',c=>prompt+=c)
  process.stdin.on('end',()=>{
    const emit=value=>console.log(JSON.stringify(value))
    const argv=process.argv.slice(2)
    emit({type:'thread.started',thread_id:prompt.endsWith('mismatch')?'${other}':'${id}'})
    emit({type:'item.completed',item:{type:'command_execution',command:'npm test -- sample',exit_code:0,id:'test'}})
    emit({type:'item.completed',item:{type:'agent_message',text:JSON.stringify({argv,duplicate:prompt.includes('사용자: first')})}})
    emit({type:'turn.completed'})
  })`,
    { mode: 0o700 },
  )
  const turn = async (prompt: string) => {
    const run = send(prompt)
    engine.tick()
    await engine.settle()
    return db.run(run)
  }
  const first = await turn('first')
  assert.equal(first.phase, 'done', first.result ?? '')
  assert.equal(first.activity?.calls[0]?.testRunner, 'npm test')
  assert.ok(!JSON.parse(first.result!).argv.includes('--ephemeral'))
  const resumed = JSON.parse((await turn('second')).result!)
  assert.deepEqual(resumed.argv.slice(-3), ['resume', id, '-'])
  assert.equal(resumed.duplicate, false)
  assert.equal((await turn('mismatch')).phase, 'failed')
  const next = JSON.parse((await turn('continue')).result!)
  assert.ok(!next.argv.includes('resume'))
  assert.equal(next.duplicate, true)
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
