import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const exec = promisify(execFile)
export type RepoState = { branch: string | null; changed: number; stale: number }

// The folder is the user's own checkout. fsmonitor stays off so a repository
// configuration cannot run a program on the host's behalf, and status takes no locks.
export async function git(folder: string, args: string[]) {
  const { stdout } = await exec('git', ['-c', 'core.fsmonitor=false', ...args], {
    cwd: folder,
    timeout: 5000,
    maxBuffer: 4 << 20,
    env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
  })
  return stdout
}

export type FileDelta = {
  path: string
  area: 'index' | 'worktree' | 'new'
  added: number | null
  removed: number | null
}

// Only file names and counts, never patch content. --relative and the explicit
// pathspec keep nested projects inside their own directory.
export async function projectChanges(folder: string) {
  const diff = (staged: boolean) =>
    git(folder, [
      'diff',
      '--no-ext-diff',
      '--no-textconv',
      '--no-renames',
      '--relative',
      '--numstat',
      '-z',
      ...(staged ? ['--cached'] : []),
      '--',
      '.',
    ])
  const [index, worktree, untracked] = await Promise.all([
    diff(true),
    diff(false),
    git(folder, ['ls-files', '--others', '--exclude-standard', '-z', '--', '.']),
  ])
  const rows: FileDelta[] = []
  const visible = (name: string) => name && name.split('/').every((part) => part && !part.startsWith('.'))
  for (const [area, output] of [
    ['index', index],
    ['worktree', worktree],
  ] as const) {
    for (const record of output.split('\0')) {
      const [added, removed, ...parts] = record.split('\t')
      const path = parts.join('\t')
      if (visible(path))
        rows.push({
          area,
          path,
          added: added === '-' ? null : Number(added),
          removed: removed === '-' ? null : Number(removed),
        })
    }
  }
  for (const path of untracked.split('\0'))
    if (visible(path)) rows.push({ area: 'new', path, added: null, removed: null })
  return { rows: rows.slice(0, 500), truncated: rows.length > 500 }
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
