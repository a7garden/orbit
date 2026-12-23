// Explicitly opt in: two small calls against the signed-in Pi account, never part of npm test.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { EventEmitter, once } from 'node:events'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { getRequestListener } from '@hono/node-server'
import { createAPI } from '../server/api.ts'
import { LocalPi } from '../server/local-pi.ts'
import { Workspace } from '../workspace.ts'
import { Engine } from '../server/engine.ts'

test('local Pi resumes the same chat in the Orbit terminal after restart', { timeout: 200000 }, async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'orbit-pi-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const phrase = 'ORBIT_' + randomUUID().slice(0, 8)
  let thread = ''
  async function run(prompt: string) {
    const db = new Workspace(join(home, 'orbit.sqlite'))
    const api = new LocalPi(join(home, 'sessions'), { noTools: true })
    const changes = new EventEmitter()
    const events = new EventTarget()
    const terminal = !!thread
    const engine = new Engine(db, join(home, 'staff'), api, () => {
      events.dispatchEvent(new Event('change'))
      const row = db.view('pi').runs.at(-1)
      if (row?.finished && row.prompt === prompt) changes.emit('done', row)
    })
    try {
      db.requirePiSessions()
      thread ||= db.execute({
        type: 'staff.add',
        name: 'Test',
        role: 'Answer with one short code. Do not use tools.',
        project: null,
      })
      engine.start()
      const done = once(changes, 'done', { signal: AbortSignal.timeout(90000) })
      if (!terminal) await engine.execute({ type: 'message.send', thread, request: randomUUID(), prompt })
      else {
        const server = createServer()
        server.listen(0, '127.0.0.1')
        await once(server, 'listening')
        const addr = server.address()
        assert(addr && typeof addr === 'object')
        const app = createAPI(engine, '127.0.0.1:' + addr.port, events, join(home, 'empty'))
        server.on('request', getRequestListener(app.fetch))
        const client = spawn(
          process.execPath,
          ['server/cli.ts', '--port', String(addr.port), 'chat', thread],
          { stdio: ['pipe', 'ignore', 'ignore'] },
        )
        try {
          client.stdin.write(prompt + '\n')
          await Promise.race([
            done,
            once(client, 'exit').then(() => {
              throw Error('terminal disconnected')
            }),
          ])
        } finally {
          client.kill()
          server.close()
          server.closeAllConnections()
        }
      }
      const [row] = await done
      assert.equal(row.phase, 'done')
      assert.ok(row.result.trim() === phrase, 'Expected only the test code')
      return db.target(thread).session
    } finally {
      await engine.close()
      await api.close()
      db.close()
    }
  }
  const first = await run('Remember this test code. Reply with only this exact code: ' + phrase)
  assert.ok(first?.startsWith('pi:'))
  assert.equal(
    await run('What was the test code from my preceding request? Reply with that code only.'),
    first,
  )
})
