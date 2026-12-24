import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pruneWorktrees, repoState } from '../server/git.ts'

const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: 'ignore' })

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
