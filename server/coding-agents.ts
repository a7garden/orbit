import { spawn } from 'node:child_process'
import { accessSync, constants, realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'

const agents = ['pi', 'claude', 'codex'] as const

// Executable discovery and interactive launch belong to the calling terminal, never HTTP.
export function agentCatalog(path = process.env.PATH ?? '') {
  const dirs = [
    ...path.split(':').filter(isAbsolute),
    join(homedir(), '.local/bin'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
  ]
  return {
    default: 'durable',
    external: agents.map((id) => {
      for (const dir of dirs) {
        const executable = join(dir, id)
        try {
          accessSync(executable, constants.X_OK)
          if (statSync(executable).isFile()) return { id, executable }
        } catch {
          continue
        }
      }
      return { id, executable: null }
    }),
  }
}

export async function launchAgent(id: string, folder: string) {
  const agent = agentCatalog().external.find((candidate) => candidate.id === id)
  if (!agent?.executable) throw Error('설치된 코딩 에이전트를 선택하세요. orbit agents로 확인할 수 있습니다.')
  if (!isAbsolute(folder) || realpathSync(folder) !== folder || !statSync(folder).isDirectory())
    throw Error('프로젝트 경로가 변경되었습니다.')
  const { ORBIT_SERVE_HOST, ORBIT_SERVE_LOGIN, ...env } = process.env
  const child = spawn(agent.executable, [], { cwd: folder, env, stdio: 'inherit', shell: false })
  process.exitCode = await new Promise<number>((resolve, reject) => {
    child.once('error', reject)
    child.once('exit', (code) => resolve(code ?? 1))
  })
}
