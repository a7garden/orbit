import { spawn } from 'node:child_process'
import { accessSync, constants, existsSync, realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, win32, posix } from 'node:path'
import { ClaudeStream, claudeWireLimit, type ToolEvent } from './claude-stream.ts'
import { CodexStream, cliFailure } from './codex-stream.ts'
import { StringDecoder } from 'node:string_decoder'
import { engines, engineNames, type EngineId } from '../shared/preferences.ts'
import { InputError } from './input-error.ts'

type Cli = Exclude<EngineId, 'orbit'>
// Never resolve commands from project PATH entries or execute .cmd shims through cmd.exe.
const npmEntry: Partial<Record<Cli, string>> = {
  pi: '@earendil-works/pi-coding-agent/dist/bundle/cli.js',
  codex: '@openai/codex/bin/codex.js',
  claude: '@anthropic-ai/claude-code/cli.js',
  gemini: '@google/gemini-cli/dist/index.js',
}
export function agentPrograms(id: Cli | 'geist', home: string, windows: boolean, env: NodeJS.ProcessEnv) {
  const { join } = windows ? win32 : posix
  const locations = [
    join(home, '.local/bin'),
    ...(windows
      ? [
          join(home, 'scoop/shims'),
          join(home, 'AppData/Local/Microsoft/WinGet/Links'),
          join(home, 'AppData/Local/Programs', id),
        ]
      : ['/opt/homebrew/bin', '/usr/local/bin', join(home, '.volta/bin'), join(home, '.bun/bin')]),
    ...(id === 'opencode' ? [join(home, '.opencode/bin')] : []),
  ]
  const programs = locations.map((dir) => [
    join(dir, (id === 'cursor' ? 'cursor-agent' : id) + (windows ? '.exe' : '')),
  ])
  const entry = id !== 'geist' && npmEntry[id]
  if (windows && entry && env.APPDATA && win32.isAbsolute(env.APPDATA))
    programs.push([process.execPath, join(env.APPDATA, 'npm/node_modules', entry)])
  return programs
}
export function executable(id: Cli | 'geist') {
  for (const argv of agentPrograms(id, homedir(), process.platform === 'win32', process.env)) {
    try {
      const file = argv.at(-1)!
      accessSync(file, argv.length > 1 ? constants.R_OK : constants.X_OK)
      if (statSync(file).isFile()) return argv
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
  claude: [
    '--print',
    '--no-session-persistence',
    '--verbose',
    '--output-format',
    'stream-json',
    '--include-partial-messages',
  ],
  codex: ['exec', '--json', '--ephemeral', '--skip-git-repo-check', '--color', 'never', '-'],
  gemini: ['--prompt', 'Respond to the request on stdin.', '--output-format', 'text'],
  opencode: ['run', 'Respond to the request on stdin.'],
  cursor: ['--print', '--output-format', 'text'],
}
export type NativeTurn = { resume?: string; session?: string; mcp?: string[]; secret?: string }
export function nativeArgs(id: Cli, turn?: NativeTurn) {
  const defaults = cliArgs[id]
  if (!turn) return defaults
  const extra = turn.mcp ?? []
  if (id === 'claude')
    return [
      ...defaults.filter((x) => x !== '--no-session-persistence'),
      ...extra,
      ...(turn.resume ? ['--resume', turn.resume] : []),
    ]
  if (id === 'codex')
    return [
      ...defaults.slice(0, -1).filter((x) => x !== '--ephemeral'),
      ...extra,
      ...(turn.resume ? ['resume', turn.resume] : []),
      '-',
    ]
  return defaults
}
export function launchChat(
  id: Cli,
  folder: string,
  text: string,
  signal: AbortSignal,
  progress: (delta: string, replace?: boolean) => void,
  tool: (event: ToolEvent) => void,
  turn?: NativeTurn,
) {
  const program = executable(id)
  if (!program) throw new InputError(engineNames[id] + ' 실행 파일을 찾지 못했습니다.')
  if (realpathSync(folder) !== folder) throw new InputError('작업 폴더 경로를 확인하세요.')
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([k]) => !k.startsWith('ORBIT_') && !k.startsWith('PI_') && !k.startsWith('ORCA_'),
    ),
  )
  const [command, ...prefix] = program
  const child = spawn(command, [...prefix, ...nativeArgs(id, turn)], {
    cwd: folder,
    env: turn?.secret ? { ...env, ORBIT_TURN_KEY: turn.secret } : env,
    detached: process.platform !== 'win32',
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  return new Promise<string>((resolve, reject) => {
    let size = 0,
      failed = false
    const identify = (value: unknown) => {
      if (!turn || typeof value !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value))
        return
      if ((turn.resume && turn.resume !== value) || (turn.session && turn.session !== value))
        throw new InputError('CLI 세션이 바뀌었습니다. 작업 상태를 확인하세요.')
      turn.session = value
    }
    let diagnostic = ''
    child.stderr.on('data', (chunk: Buffer) => {
      diagnostic = (diagnostic + chunk.toString('utf8')).slice(-8192)
    })
    const stream =
      id === 'codex'
        ? new CodexStream(progress, tool, identify)
        : id === 'claude'
          ? new ClaudeStream(progress, tool, identify)
          : undefined
    let reason: InputError | undefined
    const invalidRecord = (error: unknown) =>
      error instanceof InputError
        ? error
        : id === 'codex'
          ? new InputError('Codex 이벤트 형식을 확인하세요. --json 지원 버전이 필요합니다.')
          : new InputError('Claude Code 스트림 형식을 확인하세요. stream-json 지원 버전이 필요합니다.')
    const output: Buffer[] = []
    const decoder = new StringDecoder('utf8')
    function stop() {
      failed = true
      if (child.pid)
        try {
          if (process.platform === 'win32') child.kill('SIGKILL')
          else process.kill(-child.pid, 'SIGKILL')
        } catch {
          /* already exited */
        }
    }
    const timer = setTimeout(
      () => {
        reason = new InputError(engineNames[id] + ' 실행 시간이 30분을 넘었습니다.')
        stop()
      },
      30 * 60 * 1000,
    )
    signal.addEventListener('abort', stop, { once: true })
    child.stdout.on('data', (chunk: Buffer) => {
      if (failed) return
      size += chunk.length
      if (size > (stream ? claudeWireLimit : 2_000_000)) {
        reason = new InputError(
          stream
            ? engineNames[id] + ' 이벤트 누계가 64 MB를 넘었습니다.'
            : engineNames[id] + ' 출력이 2 MB를 넘었습니다.',
        )
        stop()
      } else {
        const decoded = decoder.write(chunk)
        if (stream) {
          try {
            stream.write(decoded)
          } catch (error) {
            reason = invalidRecord(error)
            stop()
          }
        } else {
          output.push(chunk)
          progress(decoded)
        }
      }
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
      let answer = ''
      try {
        if (stream && !failed) {
          stream.write(decoder.end())
          answer = stream.finish()
        } else answer = Buffer.concat(output).toString('utf8').trim()
      } catch (error) {
        reason = invalidRecord(error)
      }
      const hint = code !== 0 && !signal.aborted && cliFailure(diagnostic)
      if (hint && !failed) reject(new InputError(engineNames[id] + ': ' + hint))
      else if (reason) reject(reason)
      else if (code !== 0 || failed || !answer)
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
