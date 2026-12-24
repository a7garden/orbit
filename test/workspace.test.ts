import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, readdirSync, realpathSync, rmSync } from 'node:fs'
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

test('relocating a project moves its conversations and refuses missing, shared or busy folders', (t) => {
  const { open, dir } = fixture(t)
  const db = open()
  const before = realpathSync(mkdtempSync(join(dir, 'before-')))
  const after = realpathSync(mkdtempSync(join(dir, 'after-')))
  db.addProject('app', before)
  db.addProject('other', dir)
  const chat = db.execute({ type: 'project.session', project: 'app', name: 'Chat' })
  const first = db.execute({ type: 'message.send', thread: chat, prompt: 'hi', request: randomUUID() })
  assert.equal(db.executionFolder(db.run(first), dir), before)
  assert.equal(db.sharedNote(db.run(first)), '')
  assert.throws(() => db.execute({ type: 'project.relocate', id: 'app', folder: after }), /진행 중인 대화/)
  db.execute({ type: 'run.cancel', id: first })
  assert.throws(
    () => db.execute({ type: 'project.relocate', id: 'app', folder: join(dir, 'missing') }),
    /폴더의 절대 경로/,
  )
  assert.throws(() => db.execute({ type: 'project.relocate', id: 'app', folder: dir }), /다른 프로젝트/)
  assert.throws(() => db.execute({ type: 'project.relocate', id: 'nobody', folder: after }), /찾을 수 없/)
  assert.equal(db.execute({ type: 'project.relocate', id: 'app', folder: after }), 'app')
  assert.equal(db.project('app').folder, after)
  assert.equal(db.workdir(db.target(chat), dir), after)
  assert.deepEqual(readdirSync(before), [])
  const second = db.execute({ type: 'message.send', thread: chat, prompt: 'again', request: randomUUID() })
  assert.equal(db.executionFolder(db.run(second), dir), after)
  db.close()
})

test('project context states the folder rule and dispatch notes other running conversations', (t) => {
  const { open, dir } = fixture(t)
  const db = open()
  db.addProject('app', realpathSync(mkdtempSync(join(dir, 'app-'))))
  const one = db.execute({ type: 'project.session', project: 'app', name: 'One' })
  const two = db.execute({ type: 'project.session', project: 'app', name: 'Two' })
  const bot = db.execute({ type: 'staff.add', name: 'Bot', role: 'Review', project: null })
  const send = (thread: string) =>
    db.run(db.execute({ type: 'message.send', thread, prompt: 'x', request: randomUUID() }))
  const mine = send(one)
  assert.match(
    mine.context,
    /\[프로젝트 · app\]\n[^\n]+\n이 폴더에서 직접 작업합니다\. Git 워크트리나 임시 체크아웃을 만들지 마세요\./,
  )
  // Only other conversations of the same project count; the run asking is excluded.
  assert.equal(db.sharedNote(mine), '')
  assert.equal(db.sharedNote(send(bot)), '')
  send(two)
  send(two)
  assert.match(db.sharedNote(mine), /\[공유 폴더\]\n같은 프로젝트의 다른 대화 1개가 진행 중입니다/)
  assert.equal(db.sharedNote(send(bot)), '')
  db.close()
})
