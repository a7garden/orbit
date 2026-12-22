import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Workspace } from '../workspace.ts'

function fixture(t: import('node:test').TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'orbit-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const open = () => new Workspace(join(dir, 'test.sqlite'))
  return { open, dir }
}

test('nested instructions follow parents and do not leak to unrelated projects', (t) => {
  const { open, dir } = fixture(t)
  const db = open()
  db.addGroup('games', 'mute')
  db.addGroup('pixel', 'palette', 'games')
  const folder = mkdtempSync(join(dir, 'game-'))
  db.addProject('game', folder, 'pixel')
  db.addProject('other', dir)
  db.updateGroup('games', 'test input')
  db.close()
  const next = open()
  assert.deepEqual(
    next.project('game').groups.map((g) => [g.id, g.instructions]),
    [
      ['games', 'test input'],
      ['pixel', 'palette'],
    ],
  )
  assert.deepEqual(next.project('other').groups, [])
  assert.deepEqual(readdirSync(folder), [])
  next.close()
})

test('invalid links and duplicate paths are rejected', (t) => {
  const { open, dir } = fixture(t)
  const db = open()
  assert.throws(() => db.addGroup('a', 'rule', 'a'), /CHECK/)
  assert.throws(() => db.addGroup('a', 'rule', 'missing'), /FOREIGN KEY/)
  assert.throws(() => db.addProject('game', dir, 'missing'), /FOREIGN KEY/)
  db.addProject('game', dir)
  assert.throws(() => db.addProject('alias', dir + '/.'), /UNIQUE/)
  db.close()
})

test('staff conversation survives reconnects and remains unique per staff member', (t) => {
  const { open } = fixture(t)
  const db = open()
  const id = db.execute({ type: 'staff.add', name: 'Business', role: 'Brief', project: null })
  db.bind(id, 'session-1')
  db.execute({ type: 'staff.edit', id, name: 'Business lead', role: 'Report' })
  db.close()
  const next = open()
  assert.equal(next.target(id).session, 'session-1')
  assert.equal(next.target(id).name, 'Business lead')
  const other = next.execute({ type: 'staff.add', name: 'Marketing', role: 'Plan', project: null })
  assert.notEqual(other, id)
  assert.throws(() => next.bind(other, 'session-1'), /UNIQUE/)
  next.close()
})
