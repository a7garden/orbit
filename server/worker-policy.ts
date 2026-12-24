import { homedir } from 'node:os'
import { realpathSync, existsSync } from 'node:fs'
import { join, resolve, parse } from 'node:path'

// A second boundary beyond the empty tool registry: model requests need network, but not subprocesses,
// inspector, worker threads, native addons, project files, other sessions, or the host's SQLite database.
export function restrictedOptions(session: string, env: NodeJS.ProcessEnv) {
  const home = env.HOME || homedir()
  const configured = env.PI_CODING_AGENT_DIR || join(home, '.pi', 'agent')
  const agent = resolve(
    configured === '~' ? home : configured.startsWith('~/') ? join(home, configured.slice(2)) : configured,
  )
  const root = resolve(import.meta.dirname, '..')
  const writable = [agent, session]
  const readable = [
    ...writable,
    ...['node_modules', 'package.json', 'server', 'shared', 'plugins'].map((d) => join(root, d)),
  ]
  function allow(name: string, paths: string[]) {
    const result = new Set<string>()
    for (const path of paths) {
      if (path.includes('*') || path.includes(',') || resolve(path) === parse(resolve(path)).root)
        throw Error('Invalid worker path')
      result.add('--allow-fs-' + name + '=' + resolve(path))
      if (existsSync(path)) result.add('--allow-fs-' + name + '=' + realpathSync(path))
    }
    return [...result]
  }
  return ['--permission', '--allow-net', ...allow('read', readable), ...allow('write', writable)]
}
