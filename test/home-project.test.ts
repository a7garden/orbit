import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Workspace } from '../workspace.ts'
import { command } from '../shared/model.ts'

function fixture(t: TestContext) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'orbit-home-')))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return { root, open: () => new Workspace(join(root, 'orbit.sqlite')) }
}

test('unspecified sessions share Home files but not history; explicit private sessions stay private', (t) => {
  const { root, open } = fixture(t)
  const db = open()
  const home = db.ensureHome(root)
  assert.equal(home, '홈')
  const first = db.execute(command.parse({ type: 'session.add' }))
  const second = db.execute({ type: 'session.add' })
  const personal = db.execute({ type: 'session.add', project: null })
  assert.notEqual(first, second)
  assert.notEqual(db.target(first).name, db.target(second).name)
  for (const id of [first, second]) {
    assert.equal(db.target(id).project, home)
    assert.equal(db.workdir(db.target(id), root), join(root, 'home'))
  }
  assert.equal(db.workdir(db.target(personal), root), join(root, personal))
  db.close()
  const next = open()
  assert.equal(next.ensureHome(root), home)
  assert.equal(next.view('offline').homeProject, home)
  assert.equal(next.view('offline').projects.length, 1)
  assert.equal(next.target(first).project, home)
  next.close()
})

test('Home does not adopt an existing name, path or conversation and stays at the top level', (t) => {
  const { root, open } = fixture(t)
  const db = open()
  const existing = join(root, 'home')
  mkdirSync(existing)
  db.addProject('홈', existing)
  const old = db.execute({ type: 'session.add', project: '홈' })
  const home = db.ensureHome(root)
  assert.equal(home, '홈 2')
  assert.equal(db.ensureHome(root), home)
  assert.equal(db.project('홈').folder, existing)
  assert.equal(db.target(old).project, '홈')
  assert.notEqual(db.project(home).folder, existing)
  assert.equal(db.target(db.execute({ type: 'session.add' })).project, home)
  db.execute({ type: 'group.add', id: '작업', parent: null, instructions: '' })
  assert.throws(() => db.execute({ type: 'project.move', id: home, group: '작업' }), /홈 프로젝트/)
  assert.throws(() => db.execute({ type: 'project.edit', id: home, group: '작업', packs: [] }), /홈 프로젝트/)
  db.close()
})

test('Home rejects a symlink to another folder', (t) => {
  const { root, open } = fixture(t)
  const db = open()
  symlinkSync(root, join(root, 'home'), 'junction')
  assert.throws(() => db.ensureHome(root), /홈 프로젝트/)
  assert.equal(db.view('offline').homeProject, undefined)
  db.close()
})
