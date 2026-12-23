import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { once } from 'node:events'
import { join } from 'node:path'
import { writeFileSync, realpathSync } from 'node:fs'
import { serve } from '@hono/node-server'
import { createAPI } from '../server/api.ts'
import { Engine } from '../server/engine.ts'
import { environment } from './product.ts'
import { parseResponse, parameters } from '../server/adapter-cli.ts'
import { providers } from '../shared/agents.ts'

const id = () => crypto.randomUUID()
const job = (project = 'A') => ({
  type: 'agent.delegate',
  agent: 'codex',
  project,
  prompt: 'Review this',
  request: id(),
})
test('leases, same-project handoff, approval and restart recovery reject stale completions', (t) => {
  const { db, run, thread } = environment(t)
  const task = run(job())
  const get = () => db.agentJob('A', task).job
  const lease = id(),
    revision = get().revision
  const start = { type: 'agent.start', project: 'A', id: task, revision, lease }
  run(start)
  assert.throws(() => run(start))
  assert.ok(!JSON.stringify(db.agentJobs('A')).includes(lease))
  const finish = {
    type: 'agent.finish',
    project: 'A',
    id: task,
    lease,
    code: 0,
    session: id(),
    result: 'external result',
  }
  assert.throws(() => run({ ...finish, lease: id() }))
  run(finish)
  assert.throws(() => run(finish))
  assert.throws(() => run({ ...job('B'), source: task }))
  assert.throws(() => run({ ...job(), agent: 'claude', resume: task }))
  const second = run({ ...job(), resume: task })
  assert.throws(() => run({ ...job(), resume: task }))
  run({ ...start, id: second, revision: db.agentJob('A', second).job.revision })
  db.recoverAgents()
  assert.equal(db.agentJob('A', second).job.phase, 'uncertain')
  assert.throws(() => run({ ...finish, id: second }))
  const forwarded = run({
    type: 'agent.forward',
    project: 'A',
    thread,
    request: id(),
    id: task,
    revision: get().revision,
  })
  assert.equal(db.run(forwarded).phase, 'approval')
  assert.ok(db.isolated(db.run(forwarded)))
  assert.equal(db.claim(), null)
  assert.ok(!JSON.stringify(db.history('A')).includes('external result'))
})
test('snapshot grants and revisions are checked again on review and on claim', (t) => {
  const { db, run } = environment(t)
  const page = run({ type: 'page.create', project: 'A', app: 'boards', action: 'tasks', name: 'Page' })
  const data = { ...job(), page, pageRevision: db.page(page).revision }
  assert.throws(() => run(data), /권한/)
  run({ type: 'project.pageAccess', project: 'A', access: 'read' })
  const task = run(data)
  const initial = db.agentJob('A', task, true)
  assert.ok('snapshot' in initial && initial.snapshot?.id === page)
  const start = { type: 'agent.start', project: 'A', id: task, revision: initial.job.revision, lease: id() }
  run({ type: 'project.pageAccess', project: 'A', access: 'off' })
  assert.throws(() => run(start), /권한/)
  run({ type: 'project.pageAccess', project: 'A', access: 'read' })
  run({ type: 'page.rename', id: page, revision: data.pageRevision, name: 'Renamed' })
  assert.throws(() => run(start), /버전/)
  assert.equal(db.agentJob('A', task).job.phase, 'queued')
})
test('external parser ignores tool output and rejects failures, invalid sessions and oversized replies', () => {
  const session = id()
  for (const agent of providers) {
    assert.throws(() => parameters(agent, '--project', false))
    assert.throws(() => parseResponse(agent, '{"type":"tool_result","text":"secret"}', session))
  }
  for (const [result, is_error] of [
    ['X'.repeat(32001), false],
    ['ignored', true],
  ])
    assert.throws(() =>
      parseResponse(
        'claude',
        JSON.stringify({ type: 'result', session_id: session, is_error, result }),
        session,
      ),
    )
})
test(
  'real loopback CLI with three fixture binaries: stdin only, resume, results, cancellation and interactive status',
  { timeout: 40000 },
  async (t) => {
    const { db, run, dir } = environment(t)
    const changes = new EventTarget()
    const engine = new Engine(db, dir, undefined, () => changes.dispatchEvent(new Event('change')))
    let serverAPI: ReturnType<typeof createAPI>
    const server = serve({ hostname: '127.0.0.1', port: 0, fetch: (req) => serverAPI.fetch(req) })
    await once(server, 'listening')
    const address = server.address()!
    if (typeof address === 'string') throw Error('missing port')
    const port = String(address.port)
    serverAPI = createAPI(engine, '127.0.0.1:' + port, changes, 'dist')
    const execute = async (...args: string[]) => {
      const { stdout } = await promisify(execFile)(
        process.execPath,
        ['server/cli.ts', '--port', port, ...args],
        { timeout: 12000, env: { PATH: dir, HOME: dir, ORBIT_SERVE_LOGIN: 'test', ORBIT_CUSTOM: 'test' } },
      )
      return stdout.trim() ? JSON.parse(stdout) : null
    }
    const session = id()
    for (const agent of providers)
      writeFileSync(
        join(dir, agent),
        '#!' +
          realpathSync(process.execPath) +
          '\n' +
          `const args=process.argv.slice(2),assert=require('node:assert/strict');
  assert.equal(process.cwd(),${JSON.stringify(join(dir, 'A'))});assert.ok(!process.env.ORBIT_SERVE_LOGIN&&!process.env.ORBIT_CUSTOM);
  if(!args.length)process.exit(0);
  const agent=${JSON.stringify(agent)};
  const content=require('node:fs').readFileSync(0,'utf8');assert.match(content,/Review this/);assert.ok(!args.join(' ').includes('Review this'));
  if(content.includes('hold-open')){process.stdin.resume();require('node:net').createServer(()=>{}).listen(0,'127.0.0.1');return}
  if(agent==='codex'){
    assert.ok(args.includes('read-only'));if(args.includes('resume'))assert.ok(args.includes('${session}'));
    console.log(JSON.stringify({type:'thread.started',thread_id:'${session}'}));
    console.log(JSON.stringify({type:'item.completed',item:{type:'agent_message',text:'Review ready'}}));
  }else if(agent==='claude'){
    assert.ok(args.includes('--safe-mode'));assert.ok(!args.includes('Bash'));console.log(JSON.stringify({type:'result',result:'Review ready',session_id:'${session}'}));
  }else{
    assert.ok(args.includes('--no-extensions'));console.log(JSON.stringify({type:'message_end',message:{role:'assistant',content:[{type:'thinking',text:'excluded'},{type:'text',text:'Review ready'}]}}));
  }`,
        { mode: 0o700 },
      )
    try {
      engine.start()
      const processJob = async (task: string) => {
        const { job } = await execute('agent', 'review', 'A', task)
        assert.equal(job.phase, 'queued')
        const done = await execute('agent', 'work', 'A', task, '--approve', job.revision)
        assert.equal(done.job.result, 'Review ready')
        return done.job
      }
      for (const agent of providers) {
        const { id: task } = await execute(
          'agent',
          'delegate',
          'A',
          agent,
          '--json',
          JSON.stringify({ prompt: 'Review this' }),
        )
        await assert.rejects(execute('agent', 'work', 'A', task, '--approve', id()))
        const completed = await processJob(task)
        assert.equal(completed.phase, 'done')
        if (agent === 'codex')
          assert.equal((await processJob(run({ ...job(), resume: task }))).session, session)
      }
      const hold = run({ ...job(), prompt: 'Review this: hold-open' })
      const started = once(changes, 'change', { signal: AbortSignal.timeout(6000) })
      const request = assert.rejects(
        execute('agent', 'work', 'A', hold, '--approve', db.agentJob('A', hold).job.revision),
      )
      await started
      await engine.execute({
        type: 'agent.cancel',
        project: 'A',
        id: hold,
        revision: db.agentJob('A', hold).job.revision,
      })
      await request
      assert.equal(db.agentJob('A', hold).job.phase, 'cancelled')
      await execute('code', 'A', 'pi')
      const latest = db.agentJobs('A').jobs[0]
      assert.equal(latest.interactive, 1)
      assert.equal(latest.phase, 'done')
      assert.equal(latest.result, null)
    } finally {
      server.close()
      await engine.close()
    }
  },
)
