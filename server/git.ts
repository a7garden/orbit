import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const exec = promisify(execFile)
export type RepoState = { branch: string | null; changed: number; stale: number }

// The folder is the user's own checkout. fsmonitor stays off so a repository
// configuration cannot run a program on the host's behalf, and status takes no locks.
async function git(folder: string, args: string[]) {
  const { stdout } = await exec('git', ['-c', 'core.fsmonitor=false', ...args], {
    cwd: folder,
    timeout: 5000,
    maxBuffer: 4 << 20,
    env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
  })
  return stdout
}

// Null for an ordinary folder or when git is unavailable.
export async function repoState(folder: string): Promise<RepoState | null> {
  try {
    const [status, trees] = await Promise.all([
      git(folder, ['status', '--porcelain', '--branch', '--untracked-files=normal']),
      git(folder, ['worktree', 'list', '--porcelain']),
    ])
    const lines = status.split('\n').filter(Boolean)
    const head = lines[0]?.startsWith('## ') ? lines[0].slice(3) : ''
    const branch = head.startsWith('No commits yet on ')
      ? head.slice(18)
      : head && !head.startsWith('HEAD')
        ? head.replace(/\.\.\..*$/, '')
        : null
    return {
      branch,
      changed: lines.length - (head ? 1 : 0),
      stale: trees.split('\n').filter((line) => /^prunable\b/.test(line)).length,
    }
  } catch {
    return null
  }
}

// Drops records of worktrees whose directories are already gone. Touches no files.
export async function pruneWorktrees(folder: string) {
  await git(folder, ['worktree', 'prune'])
}
