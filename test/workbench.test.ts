import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Workspace } from '../workspace.ts'
import { command } from '../shared/model.ts'
import { LiveTurn } from '../server/progress.ts'
import { Engine } from '../server/engine.ts'
import { projectIcon } from '../server/project-icon.ts'
import { listFolder } from '../server/tree.ts'

function fixture(t: TestContext) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'orbit-workbench-')))
  const folder = join(root, 'project')
  mkdirSync(folder)
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return { folder, open: () => new Workspace(join(root, 'test.sqlite')) }
}
const png =
  'iVBORw0KGgoAAAANSUhEUgAAAGAAAABgAQAAAADK40qVAAAAHklEQVR4nGP8z4AATEhshlEOwyiHYZQzGgYQMDQ5ALNbAb8tf01jAAAAAElFTkSuQmCC'
const bot = { type: 'staff.add', name: 'Studio', role: 'Review', project: null } as const

test('bot portraits persist outside the state payload, survive edits and are removed when reset', (t) => {
  const { open } = fixture(t)
  const db = open()
  const id = db.execute(command.parse({ ...bot, icon: 'crew:3' }))
  assert.equal(db.target(id).icon, 'crew:3')
  const edit = { type: 'staff.edit', id, name: 'Studio', role: 'Review' } as const
  db.execute({ ...edit, icon: 'data:image/png;base64,' + png })
  const icon = db.target(id).icon!
  assert.match(icon, /^pic:/)
  assert.ok(!JSON.stringify(db.view('pi')).includes(png))
  db.execute({ ...edit, name: 'Studio 2' })
  db.execute({ type: 'staff.archive', id, archived: true })
  db.close()
  const next = open()
  next.execute({ type: 'staff.archive', id, archived: false })
  assert.equal(next.target(id).icon, icon)
  assert.deepEqual(Buffer.from(next.picture(icon.slice(4))!), Buffer.from(png, 'base64'))
  next.execute({ ...edit, icon: null })
  assert.equal(next.target(id).icon, null)
  assert.equal(next.picture(icon.slice(4)), undefined)
  next.close()
})
test('invalid artwork rolls back the entire edit and project marks reject bot-only presets', (t) => {
  const { open } = fixture(t)
  const db = open()
  const id = db.execute({ ...bot, icon: null })
  assert.equal(db.target(id).icon, null)
  for (const icon of ['18:0', 'crew:9', 'pic:user', 'https://example.org']) {
    assert.equal(command.safeParse({ ...bot, icon }).success, false)
  }
  assert.equal(
    command.safeParse({ type: 'project.edit', id: 'Studio', group: null, icon: 'crew:2' }).success,
    false,
  )
  assert.throws(
    () =>
      db.execute({ type: 'staff.edit', id, name: 'Wrong', role: 'Test', icon: 'data:image/png;base64,eA==' }),
    /아이콘/,
  )
  assert.equal(db.target(id).name, bot.name)
  db.close()
})
test('project artwork follows safe local icons, survives edits and can be rediscovered without changing settings', async (t) => {
  const { open, folder } = fixture(t)
  const db = open()
  t.after(() => db.close())
  const engine = new Engine(db, folder)
  const raw = Buffer.from(png, 'base64')
  const outside = join(folder, '..', 'outside.png')
  writeFileSync(outside, raw)
  symlinkSync(outside, join(folder, 'icon.png'))
  symlinkSync(join(folder, '..'), join(folder, 'public'))
  writeFileSync(join(folder, 'index.html'), '<link rel="icon" href="../outside.png">')
  writeFileSync(join(folder, '..', 'favicon.png'), raw)
  writeFileSync(join(folder, 'logo.png'), Buffer.alloc(600000))
  writeFileSync(join(folder, 'favicon.png'), 'not an image')
  assert.equal(await projectIcon(folder), undefined)
  writeFileSync(join(folder, 'index.html'), '<link href="/symbol.png?v=2" rel="icon">')
  writeFileSync(join(folder, 'symbol.png'), raw)
  const image = await projectIcon(folder)
  assert.match(image!, /^data:image\/png;base64,/)
  await engine.execute({
    type: 'project.add',
    folder,
    id: 'Game',
    group: null,
    packs: [],
    instructions: 'keep',
  })
  const icon = db.project('Game').icon!
  assert.match(icon, /^pic:/)
  assert.deepEqual(Buffer.from(db.picture(icon.slice(4))!), Buffer.from(image!.split(',')[1], 'base64'))
  await engine.execute({ type: 'project.edit', id: 'Game', group: null, packs: [] })
  assert.equal(db.project('Game').icon, icon)
  await engine.execute({ type: 'project.icon', id: 'Game', icon: '3:1' })
  assert.equal(db.project('Game').icon, '3:1')
  await engine.execute({ type: 'project.icon', id: 'Game', icon: null })
  assert.match(db.project('Game').icon!, /^pic:/)
  assert.equal(db.project('Game').instructions, 'keep')
})
test('renaming a project chat preserves its binding and cannot rename a bot', (t) => {
  const { open, folder } = fixture(t)
  const db = open()
  db.execute({ type: 'project.add', folder, id: 'Game', group: null, packs: [], icon: '3:2' })
  const id = db.execute({ type: 'project.session', name: 'Draft', project: 'Game' })
  const other = db.execute({ ...bot, project: 'Game', icon: '5:2' })
  db.bind(id, 'original-session')
  db.execute({ type: 'project.renameChat', id, name: 'Physics' })
  assert.throws(() => db.execute({ type: 'project.renameChat', id: other, name: 'Changed' }), /프로젝트 대화/)
  db.execute({ type: 'project.edit', id: 'Game', group: null, packs: [] })
  db.close()
  const next = open()
  assert.equal(next.target(id).session, 'original-session')
  assert.equal(next.target(id).name, 'Physics')
  assert.equal(next.target(other).name, bot.name)
  assert.equal(next.project('Game').icon, '3:2')
  assert.equal(next.view('offline').projects[0].icon, '3:2')
  next.close()
})
test('folder list exposes only visible names, skips links, and stays inside a canonical project', async (t) => {
  const { folder } = fixture(t)
  mkdirSync(join(folder, 'src'))
  mkdirSync(join(folder, '.hidden'))
  writeFileSync(join(folder, 'src', 'index.ts'), 'private content')
  writeFileSync(join(folder, 'file.txt'), 'text')
  symlinkSync(join(folder, 'src'), join(folder, 'alias'))
  assert.deepEqual(await listFolder(folder, ''), {
    entries: [
      { name: 'src', folder: true },
      { name: 'file.txt', folder: false },
    ],
    truncated: false,
  })
  assert.deepEqual((await listFolder(folder, 'src')).entries, [{ name: 'index.ts', folder: false }])
  for (const path of ['..', '.hidden', 'src/..', '/src', 'src//', 'alias', 'file.txt'])
    await assert.rejects(listFolder(folder, path), /프로젝트/)
  for (let i = 0; i < 501; i++) writeFileSync(join(folder, 'src', 'f' + i), '')
  const list = await listFolder(folder, 'src')
  assert.equal(list.entries.length, 500)
  assert.equal(list.truncated, true)
})
const delta = (delta: string) => ({
  type: 'message_update',
  assistantMessageEvent: { type: 'text_delta', delta },
})
test('live snapshots omit thinking, tool arguments, and outputs; reconnect and cancellation are independent', async () => {
  const turn = new LiveTurn('first')
  turn.accept({
    type: 'message_update',
    assistantMessageEvent: { type: 'thinking_delta', delta: 'internal' },
  })
  const start = { type: 'tool_execution_start', toolName: 'read', args: { path: 'private' } }
  turn.accept(start)
  const first = turn.stream().getReader()
  const decode = (d: Uint8Array | undefined) => JSON.parse(new TextDecoder().decode(d))
  assert.deepEqual(decode((await first.read()).value), {
    text: '',
    tool: 'read',
    actions: 1,
    calls: [{ sequence: 1, name: 'read', state: 'active' }],
  })
  const end = { type: 'tool_execution_end', result: 'private output' }
  turn.accept(end)
  turn.accept(delta('공개'))
  const second = turn.stream().getReader()
  assert.deepEqual(decode((await second.read()).value), {
    text: '공개',
    tool: null,
    actions: 1,
    calls: [{ sequence: 1, name: 'read', state: 'ended' }],
  })
  await first.cancel()
  turn.accept(delta(' 답변'))
  turn.close()
  assert.deepEqual(decode((await second.read()).value), {
    text: '공개 답변',
    tool: null,
    actions: 1,
    calls: [{ sequence: 1, name: 'read', state: 'ended' }],
  })
  assert.equal((await second.read()).done, true)
  turn.accept(delta('late'))
  assert.equal(turn.current().text, '공개 답변')
})
test('live snapshots are bounded and reset at the start of the next assistant message', () => {
  const turn = new LiveTurn('second')
  turn.accept(delta('x'.repeat(48000)))
  assert.equal(turn.current().text, 'x'.repeat(48000))
  turn.accept(delta('y'.repeat(2_000_000)))
  assert.equal(turn.current().text.length, 2_000_000)
  assert.ok(turn.current().text.startsWith('x'))
  turn.accept({ type: 'message_start', message: { role: 'assistant' } })
  assert.equal(turn.current().text, '')
  turn.close()
})
