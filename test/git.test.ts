import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { projectChanges, pruneWorktrees, repoState } from '../server/git.ts'
import { Workspace } from '../workspace.ts'
import { Engine } from '../server/engine.ts'
import { createAPI } from '../server/api.ts'

const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: 'ignore' })

test('project change list separates staged, working and new files inside a nested project', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'orbit-changes-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const folder = join(root, 'app')
  mkdirSync(folder)
  git(root, 'init', '-q')
  writeFileSync(join(folder, 'example.txt'), 'old\n')
  git(root, 'add', 'app')
  writeFileSync(join(folder, 'example.txt'), 'new\n')
  for (const file of ['private.txt', 'app/.env', 'app/new.txt']) writeFileSync(join(root, file), 'test')
  assert.deepEqual(await projectChanges(folder), {
    truncated: false,
    rows: [
      { area: 'index', path: 'example.txt', added: 1, removed: 0 },
      { area: 'worktree', path: 'example.txt', added: 1, removed: 1 },
      { area: 'new', path: 'new.txt', added: null, removed: null },
    ],
  })
})

test('repo state reports the branch, changed files and stale worktree records', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'orbit-git-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const repo = join(dir, 'repo')
  mkdirSync(repo)
  assert.equal(await repoState(repo), null)
  assert.equal(await repoState(dir).catch(() => 'thrown'), null)
  git(repo, 'init', '-q', '-b', 'main')
  assert.deepEqual(await repoState(repo), { branch: 'main', changed: 0, stale: 0 })
  git(repo, '-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'init')
  writeFileSync(join(repo, 'new.txt'), 'x')
  assert.deepEqual(await repoState(repo), { branch: 'main', changed: 1, stale: 0 })
  git(repo, 'worktree', 'add', '-q', '-b', 'side', join(dir, 'side'))
  assert.equal((await repoState(repo))?.stale, 0)
  rmSync(join(dir, 'side'), { recursive: true, force: true })
  assert.equal((await repoState(repo))?.stale, 1)
  await pruneWorktrees(repo)
  assert.deepEqual(await repoState(repo), { branch: 'main', changed: 1, stale: 0 })
  git(repo, 'checkout', '-q', '--detach', 'HEAD')
  assert.equal((await repoState(repo))?.branch, null)
})

test('repo state never runs a program configured by the repository', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'orbit-git-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const repo = join(dir, 'repo')
  mkdirSync(repo)
  git(repo, 'init', '-q', '-b', 'main')
  const marker = join(dir, 'fsmonitor-ran')
  const hook = join(dir, 'fsmonitor.sh')
  writeFileSync(hook, '#!/bin/sh\ntouch "' + marker + '"\n')
  chmodSync(hook, 0o755)
  git(repo, 'config', 'core.fsmonitor', hook)
  // The premise: an ordinary status would run the configured command.
  git(repo, 'status')
  assert.ok(existsSync(marker))
  rmSync(marker)
  assert.equal((await repoState(repo))?.changed, 0)
  assert.ok(!existsSync(marker))
})

test('a non-repository folder has no stale records to prune', async (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'orbit-git-')))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  await assert.rejects(pruneWorktrees(dir))
})

test('the host serves repo state and prunes stale records through the commands route', async (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'orbit-git-')))
  const db = new Workspace(join(dir, 'orbit.sqlite'))
  const engine = new Engine(db, dir)
  t.after(async () => {
    await engine.close()
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const repo = join(dir, 'repo')
  mkdirSync(repo)
  git(repo, 'init', '-q', '-b', 'main')
  git(repo, '-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'init')
  writeFileSync(join(repo, 'new.txt'), 'x')
  git(repo, 'worktree', 'add', '-q', '-b', 'side', join(dir, 'side'))
  rmSync(join(dir, 'side'), { recursive: true, force: true })
  db.addProject('app', repo)
  const api = createAPI(engine, '127.0.0.1:47821', new EventTarget(), dir)
  const headers = { 'X-Orbit-Client': '1', host: '127.0.0.1:47821' }
  const read = async () => (await api.request('/api/project-git?id=app', { headers })).json()
  assert.deepEqual(await read(), { branch: 'main', changed: 1, stale: 1 })
  assert.equal((await api.request('/api/project-git?id=nobody', { headers })).status, 409)
  const pruned = await api.request('/api/commands', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'project.prune', id: 'app' }),
  })
  assert.deepEqual(await pruned.json(), { id: 'app' })
  assert.deepEqual(await read(), { branch: 'main', changed: 1, stale: 0 })
})
