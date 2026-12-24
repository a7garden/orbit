import { spawn } from 'node:child_process'
import { accessSync, constants, existsSync, realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { engines, engineNames, type EngineId } from '../shared/preferences.ts'
import { InputError } from './input-error.ts'

type Cli = Exclude<EngineId, 'orbit'>
// Only host-owned launch locations. Never search a project's node_modules/.bin.
function executable(id: Cli | 'geist') {
  const names = id === 'cursor' ? ['cursor-agent'] : [id]
  for (const dir of [
    join(homedir(), '.local/bin'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
    ...(id === 'opencode' ? [join(homedir(), '.opencode/bin')] : []),
  ])
    for (const name of names) {
      const path = join(dir, name)
      try {
        accessSync(path, constants.X_OK)
        if (statSync(path).isFile()) return path
      } catch {
        continue
      }
    }
}
export function inventory() {
  const installed = engines.options.filter((id) => id === 'orbit' || !!executable(id))
  const skills: Partial<Record<EngineId, string>> = {
    orbit: '.pi/agent',
    pi: '.pi/agent',
    claude: '.claude',
    codex: '.agents',
    gemini: '.gemini',
    opencode: '.config/opencode',
    cursor: '.cursor',
  }
  return {
    engines: installed,
    geist: executable('geist')
      ? installed.filter((id) => existsSync(join(homedir(), skills[id]!, 'skills/geist/SKILL.md')))
      : [],
  }
}
export const cliArgs: Record<Cli, string[]> = {
  pi: ['--print', '--no-session'],
  claude: ['--print', '--no-session-persistence', '--output-format', 'text'],
  codex: ['exec', '--ephemeral', '--skip-git-repo-check', '--color', 'never', '-'],
  gemini: ['--prompt', 'Respond to the request on stdin.', '--output-format', 'text'],
  opencode: ['run', 'Respond to the request on stdin.'],
  cursor: ['--print', '--output-format', 'text'],
}
export function launchChat(id: Cli, folder: string, text: string, signal: AbortSignal) {
  const program = executable(id)
  if (!program) throw new InputError(engineNames[id] + ' 실행 파일을 찾지 못했습니다.')
  if (realpathSync(folder) !== folder) throw new InputError('작업 폴더 경로를 확인하세요.')
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([k]) => !k.startsWith('ORBIT_') && !k.startsWith('PI_') && !k.startsWith('ORCA_'),
    ),
  )
  const child = spawn(program, cliArgs[id], {
    cwd: folder,
    env,
    detached: true,
    stdio: ['pipe', 'pipe', 'ignore'],
  })
  return new Promise<string>((resolve, reject) => {
    let size = 0,
      failed = false
    const output: Buffer[] = []
    function stop() {
      failed = true
      if (child.pid)
        try {
          process.kill(-child.pid, 'SIGKILL')
        } catch {
          /* already exited */
        }
    }
    const timer = setTimeout(stop, 30 * 60 * 1000)
    signal.addEventListener('abort', stop, { once: true })
    child.stdout.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > 2_000_000) stop()
      else output.push(chunk)
    })
    child.stdin.on('error', () => {
      failed = true
    })
    child.on('error', () => {
      failed = true
    })
    child.once('close', (code) => {
      clearTimeout(timer)
      signal.removeEventListener('abort', stop)
      const answer = Buffer.concat(output).toString('utf8').trim()
      if (code !== 0 || failed || !answer)
        reject(
          new InputError(
            engineNames[id] + ' 응답을 받지 못했습니다. 호스트에서 로그인과 실행 권한을 확인하세요.',
          ),
        )
      else resolve(answer)
    })
    if (signal.aborted) stop()
    else child.stdin.end(text)
  })
}
