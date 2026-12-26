import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { Workspace } from '../workspace.ts'
import { Engine } from '../server/engine.ts'
import { command } from '../shared/model.ts'

test('20 projects, 1000 threads: search survives reopen and ten dispatches respect the parallel limit', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'orbit-scale-'))
  const file = join(root, 'orbit.sqlite')
  let db = new Workspace(file)
  t.after(() => {
    db.close()
    rmSync(root, { recursive: true, force: true })
  })
  assert.equal(db.policy().parallel, 3)
  db.execute(command.parse({ type: 'preferences.host', patch: { parallel: 10 } }))
  assert.throws(() => command.parse({ type: 'preferences.host', patch: { parallel: 11 } }))
  const threads: string[] = []
  for (let i = 0; i < 20; i++) {
    const project = `project-${i}`
    const folder = join(root, project)
    mkdirSync(folder)
    db.execute({ type: 'project.add', id: project, folder, group: null, packs: [] })
    for (let j = 0; j < 50; j++)
      threads.push(db.execute({ type: 'project.session', project, name: `작업 ${j}` }))
  }
  const samples: number[] = []
  const requests: string[] = []
  for (let i = 0; i < 100; i++) {
    const start = performance.now()
    const thread = threads[i * 9]
    const request = randomUUID()
    const prompt = `한글 요청 ${i}번 확인`
    const send = { type: 'message.send', thread, request, prompt } as const
    assert.equal(db.execute(send), request)
    assert.equal(db.execute(send), request)
    const found = db.messages({ q: prompt }).hits
    assert.equal(found.length, 1)
    assert.equal(found[0].id, request)
    assert.equal(db.run(found[0].id).thread, thread)
    requests.push(request)
    samples.push(performance.now() - start)
  }
  const mean = (slice: number[]) => (slice.reduce((a, b) => a + b, 0) / slice.length).toFixed(2)
  t.diagnostic(
    `Host send/replay/search mean ms: first 10 ${mean(samples.slice(0, 10))}, last 10 ${mean(samples.slice(-10))}`,
  )
  db.close()
  db = new Workspace(file)
  assert.equal(db.messages({ q: '한글 요청 0번 확인' }).hits[0].id, requests[0])
  assert.equal(db.view('offline').threads.filter((r) => threads.includes(r.id)).length, 1000)
  const sent: string[] = []
  const engine = new Engine(db, root, {
    async open() {
      return randomUUID()
    },
    async send(_session, id) {
      sent.push(id)
    },
    async read() {
      return { state: 'working', answers: [] }
    },
    async stop() {
      return true
    },
  })
  try {
    engine.tick()
    await engine.settle()
    assert.deepEqual(new Set(sent), new Set(requests.slice(0, 10)))
    assert.equal(db.inFlight().length, 10)
    assert.equal(db.run(requests[10]).phase, 'queued')
    engine.tick()
    await engine.settle()
    assert.equal(sent.length, 10)
  } finally {
    await engine.close()
  }
})
