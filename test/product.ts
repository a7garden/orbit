import { type TestContext } from 'node:test'
import { mkdtempSync, mkdirSync, realpathSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Workspace } from '../workspace.ts'
import { command } from '../shared/model.ts'
export function environment(t: TestContext) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'orbit-product-')))
  const path = join(dir, 'test.sqlite')
  const db = new Workspace(path)
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const run = (data: unknown, now?: number) => db.execute(command.parse(data), now)
  for (const id of ['A', 'B']) {
    const folder = join(dir, id)
    mkdirSync(folder)
    run({ type: 'project.add', id, folder, group: null, packs: [] })
  }
  const thread = run({ type: 'staff.add', project: 'A', name: 'QA', role: 'Review' })
  return { dir, path, db, run, thread }
}
