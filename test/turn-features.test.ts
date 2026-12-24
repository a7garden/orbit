import test from 'node:test'
import assert from 'node:assert/strict'
import {
  mkdtempSync,
  rmSync,
  writeFileSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  unlinkSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { git } from '../server/git.ts'
import { TurnReviews } from '../server/turn-review.ts'
import { Questions } from '../server/interaction.ts'
import { serveApps } from '../server/cli-apps.ts'
import { nativeArgs } from '../server/chat-cli.ts'
import { Workspace } from '../workspace.ts'

function directory(t: import('node:test').TestContext) {
  const path = realpathSync(mkdtempSync(join(tmpdir(), 'orbit-review-')))
  t.after(() => rmSync(path, { recursive: true, force: true }))
  return path
}
test('project forks stop at the selected turn and preserve policy but not native session identity', (t) => {
  const folder = directory(t),
    db = new Workspace(':memory:')
  t.after(() => db.close())
  db.execute({ type: 'project.add', id: 'Test', folder, group: null, packs: [] })
  const thread = db.execute({ type: 'project.session', project: 'Test', name: 'Original' })
  db.execute({ type: 'preferences.thread', id: thread, patch: { engine: 'codex' } })
  function turn(thread: string, prompt: string) {
    const request = crypto.randomUUID()
    db.execute({ type: 'message.send', thread, prompt, request })
    const row = db.claim()!
    db.running(row.id)
    db.finish(row.id, 'done', 'reply ' + prompt)
    return row.id
  }
  const fork = turn(thread, 'first')
  turn(thread, 'second')
  const id = crypto.randomUUID()
  db.saveCliSession(thread, 'codex', folder, id)
  assert.equal(db.cliSession(thread, 'codex', folder), id)
  assert.equal(db.cliSession(thread, 'codex', folder + '/other'), undefined)
  assert.equal(db.cliSession(thread, 'claude', folder), undefined)
  const next = db.execute({ type: 'project.session', project: 'Test', name: 'Copy', fork })
  assert.equal(db.effective(db.target(next)).engine, 'codex')
  assert.equal(db.cliSession(next, 'codex', folder), undefined)
  db.execute({ type: 'message.send', thread: next, prompt: 'next', request: crypto.randomUUID() })
  const note = db.forkNote(db.claim()!)
  assert.match(note, /reply first/)
  assert.doesNotMatch(note, /second/)
  assert.deepEqual(nativeArgs('codex', { resume: id }).slice(-3), ['resume', id, '-'])
  assert.ok(!nativeArgs('claude', { resume: id }).includes('--no-session-persistence'))
})
test('tool approval is single-use, expires with the owning request and revalidates policy', async () => {
  const questions = new Questions(),
    controller = new AbortController()
  const ask = () =>
    questions.ask('thread', 'run', { kind: 'tool', title: 'read' }, controller.signal, () => {})
  const p = ask(),
    { id } = questions.list()[0]
  assert.equal(
    questions.answer(id, 'anything', () => true),
    false,
  )
  assert.ok(questions.answer(id, 'yes', () => true))
  assert.equal(await p, 'yes')
  assert.equal(
    questions.answer(id, 'yes', () => true),
    false,
  )
  const stale = ask()
  assert.equal(
    questions.answer(questions.list()[0].id, 'yes', () => false),
    false,
  )
  assert.equal(await stale, null)
  const aborted = ask()
  controller.abort()
  assert.equal(await aborted, null)
  assert.equal(questions.list().length, 0)
})
test('turn review refuses later edits, symlinks and active runs; restores pre-existing unstaged contents', async (t) => {
  const root = directory(t),
    file = join(root, 'sample.txt')
  await git(root, ['init', '-q'])
  writeFileSync(file, 'index')
  writeFileSync(join(root, '.env'), 'secret')
  await git(root, ['add', '-f', 'sample.txt', '.env'])
  writeFileSync(file, 'mine')
  const review = new TurnReviews()
  await review.begin('r', root)
  writeFileSync(file, 'after')
  writeFileSync(join(root, '.env'), 'changed')
  await review.finish('r')
  assert.deepEqual(review.show('r', root).files, ['sample.txt'])
  assert.match(review.show('r', root, 'sample.txt').patch!, /-mine/)
  await assert.rejects(review.undo('r', root, 'sample.txt', () => false))
  writeFileSync(file, 'later')
  await assert.rejects(review.undo('r', root, 'sample.txt', () => true))
  assert.equal(readFileSync(file, 'utf8'), 'later')
  unlinkSync(file)
  symlinkSync('.env', file)
  await assert.rejects(review.undo('r', root, 'sample.txt', () => true))
  unlinkSync(file)
  writeFileSync(file, 'after')
  await review.undo('r', root, 'sample.txt', () => true)
  assert.equal(readFileSync(file, 'utf8'), 'mine')
  assert.deepEqual(review.list(), [])
})
test('CLI MCP exposes only granted tools during a single active turn', async (t) => {
  const cancel = new AbortController()
  let calls = 0
  const apps = await serveApps(
    {
      tools: ['orbit_pages'],
      invoke() {
        calls++
        return 'ok'
      },
    },
    cancel.signal,
  )
  t.after(apps.close)
  const post = (name: string, key = apps.secret) =>
    fetch(apps.url, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key },
      body: JSON.stringify({ id: 1, method: 'tools/call', params: { name } }),
    })
  assert.equal((await post('orbit_pages', crypto.randomUUID())).status, 403)
  assert.equal((await post('orbit_update')).status, 403)
  assert.equal((await (await post('orbit_pages')).json()).result.content[0].text, 'ok')
  cancel.abort()
  assert.equal((await post('orbit_pages')).status, 403)
  assert.equal(calls, 1)
  for (const engine of ['codex', 'claude']) assert.ok(!apps.args(engine).join(' ').includes(apps.secret))
})
