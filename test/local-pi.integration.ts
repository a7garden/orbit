// Explicitly opt in: two small calls against the signed-in Pi account, never part of npm test.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { EventEmitter, once } from 'node:events'
import { LocalPi } from '../server/local-pi.ts'
import { Workspace } from '../workspace.ts'
import { Engine } from '../server/engine.ts'

test(
  'local Pi uses the signed-in default and reopens the same employee session after restart',
  { timeout: 200000 },
  async (t) => {
    const home = mkdtempSync(join(tmpdir(), 'orbit-pi-'))
    t.after(() => rmSync(home, { recursive: true, force: true }))
    const executable = join(home, 'pi')
    writeFileSync(executable, '#!/bin/sh\nexec "$HOME/.local/bin/pi" --no-tools "$@"\n', { mode: 0o700 })
    const phrase = 'ORBIT_' + randomUUID().slice(0, 8)
    let thread = ''
    async function run(prompt: string) {
      const db = new Workspace(join(home, 'orbit.sqlite'))
      const api = new LocalPi(join(home, 'sessions'), executable)
      const changes = new EventEmitter()
      const engine = new Engine(db, join(home, 'staff'), api, () => {
        const row = db.view('pi').runs[0]
        if (row?.finished) changes.emit('done', row)
      })
      try {
        db.requireRuntime('pi')
        thread ||= db.execute({
          type: 'staff.add',
          name: 'Test',
          role: 'Answer with one short code. Do not use tools.',
          project: null,
        })
        engine.start()
        const done = once(changes, 'done', { signal: AbortSignal.timeout(90000) })
        await engine.execute({ type: 'message.send', thread, request: randomUUID(), prompt })
        const [row] = await done
        assert.equal(row.phase, 'done', row.phase === 'failed' ? row.result : row.phase)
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
  },
)
