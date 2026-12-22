import { join } from 'node:path'
import { once, EventEmitter } from 'node:events'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { launchRoam } from '../server/launch.ts'
import { makePreview, previewReply } from '../server/preview.ts'
import { Workspace } from '../workspace.ts'
import { Engine } from '../server/engine.ts'

test(
  'real Roam on loopback: manual and approved scheduled work share a session, including after restart',
  { timeout: 90000 },
  async () => {
    const preview = await makePreview()
    const path = join(preview.dir, 'orbit.sqlite')
    const dir = join(preview.dir, 'pi')
    const switches = new EventEmitter()
    const connect = async () => {
      const running = await launchRoam(dir, preview.env)
      const db = new Workspace(path)
      const engine = new Engine(
        db,
        join(preview.dir, 'staff'),
        running.api,
        () => {
          const run = db.view('preview').runs.at(-1)
          if (run && run.finished !== null) switches.emit('finished', run)
        },
        true,
      )
      engine.start()
      return {
        db,
        engine,
        close: async () => {
          await engine.close()
          db.close()
          await running.close()
        },
      }
    }
    let app: Awaited<ReturnType<typeof connect>> | undefined
    try {
      app = await connect()
      preview.seed(app.db)
      const pending = app.engine.view().runs[0]
      const whenDone = () => once(switches, 'finished', { signal: AbortSignal.timeout(25000) })
      const first = whenDone()
      await app.engine.execute({
        type: 'run.review',
        decision: 'approve',
        id: pending.id,
        revision: pending.revision,
      })
      const [report] = await first
      assert.equal(report.result, previewReply)
      const session = app.db.target(report.thread).session
      assert(session)
      await app.close()
      app = undefined
      app = await connect()
      assert.equal(app.db.target(report.thread).session, session)
      const second = whenDone()
      const id = await app.engine.execute({
        type: 'message.send',
        thread: report.thread,
        prompt: 'continue',
        request: crypto.randomUUID(),
      })
      const [answer] = await second
      assert.equal(answer.id, id)
      assert.equal(answer.result, previewReply)
      assert.equal(app.db.target(report.thread).session, session)
      assert.equal(app.engine.view().runs.length, 2)
    } finally {
      await app?.close()
      preview.close()
    }
  },
)
