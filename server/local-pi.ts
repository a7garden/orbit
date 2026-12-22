import { LiveTurn } from './progress.ts'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { accessSync, constants, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { AgentRuntime } from './roam.ts'

export const piPath = join(homedir(), '.local/bin/pi')
type Status = Awaited<ReturnType<AgentRuntime['read']>>
type Turn = { live: LiveTurn; status: Status; abort: () => void; closed: Promise<void> }
const idle: Status = { state: 'idle', answers: [] }
const bootError = '이 Mac의 Pi를 시작하지 못했습니다. pi 로그인과 세션 파일을 확인하세요.'

// One Pi process per turn. Only Pi loads its account, defaults, and session history.
// The orbit host never reads the user's auth store or passes prompts on argv.
export class LocalPi implements AgentRuntime {
  readonly mode = 'pi'
  #dir: string
  #bin: string
  #turns = new Map<string, Turn>()
  constructor(directory: string, executable = piPath) {
    accessSync(executable, constants.X_OK)
    this.#bin = executable
    this.#dir = directory
    mkdirSync(directory, { recursive: true, mode: 0o700 })
  }
  async open() {
    const id = randomUUID()
    mkdirSync(join(this.#dir, id), { mode: 0o700 })
    return 'pi:' + id
  }
  async send(session: string, requestId: string, text: string, folder: string) {
    const id = session.slice(3)
    if (!/^pi:[0-9a-f-]{36}$/.test(session) || this.#turns.get(session)?.status.state === 'working')
      throw Error('Invalid or active local session')
    const dir = join(this.#dir, id)
    accessSync(dir, constants.W_OK)
    const marker = join(dir, '.submitted')
    // Host-only proxy identity must not become part of the employee's tool environment.
    const { ORBIT_SERVE_HOST, ORBIT_SERVE_LOGIN, ...env } = process.env
    const child = spawn(this.#bin, ['--mode', 'rpc', '--session-dir', dir, '--session-id', id], {
      env,
      cwd: folder,
      stdio: ['pipe', 'pipe', 'ignore'],
    })
    const write = (command: object) => {
      if (child.stdin.writable) child.stdin.write(JSON.stringify(command) + '\n')
    }
    const closed = Promise.withResolvers<void>()
    let submitted = false
    let settled = false
    let final: Status | undefined
    let answer = ''
    let error = false
    let ending = false
    let force: NodeJS.Timeout | undefined
    const finish = (status?: Status) => {
      if (ending) return
      ending = true
      final = status
      clearTimeout(startup)
      child.stdin.end()
      force = setTimeout(() => child.kill('SIGKILL'), 6000)
    }
    const failed = (message: string) => ({ ...idle, failure: message })
    const startup = setTimeout(() => finish(failed(bootError)), 45000)
    const live = new LiveTurn(requestId)
    const turn: Turn = {
      live,
      status: { state: 'working', answers: [] },
      closed: closed.promise,
      abort: () => {
        if (submitted && !settled) write({ type: 'abort' })
        finish()
      },
    }
    this.#turns.set(session, turn)
    child.stdin.on('error', () => finish())
    child.on('error', () => finish())
    child.once('close', () => {
      clearTimeout(startup)
      clearTimeout(force)
      turn.status = final ?? (submitted ? idle : failed(bootError))
      live.close()
      closed.resolve()
    })
    let buffer = ''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      if (ending) return
      buffer += chunk
      let lf: number
      while (!ending && (lf = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, lf).trim()
        buffer = buffer.slice(lf + 1)
        if (!line) continue
        try {
          const event = JSON.parse(line)
          if (submitted) live.accept(event)
          if (event.type === 'extension_ui_request') {
            if (['select', 'confirm', 'input', 'editor'].includes(event.method))
              write({ type: 'extension_ui_response', id: event.id, cancelled: true })
          } else if (event.type === 'response' && event.id === 'ready' && !submitted) {
            const state = event.data
            if (
              !event.success ||
              !state?.model ||
              state.sessionId !== id ||
              state.isStreaming ||
              (existsSync(marker) && !state.messageCount)
            ) {
              finish(failed(bootError))
              continue
            }
            clearTimeout(startup)
            if (!existsSync(marker)) writeFileSync(marker, '', { flag: 'wx', mode: 0o600 })
            submitted = true
            write({ type: 'prompt', id: requestId, message: text })
          } else if (
            event.type === 'response' &&
            event.id === requestId &&
            (!event.success || event.data?.disposition === 'handled')
          ) {
            finish(failed('Pi가 요청을 받지 않았습니다. Pi 설정과 확장 기능을 확인하세요.'))
          } else if (submitted && event.type === 'message_end' && event.message?.role === 'assistant') {
            error = ['error', 'aborted'].includes(event.message.stopReason)
            answer = event.message.content
              .filter((c: { type: string }) => c.type === 'text')
              .map((c: { text: string }) => c.text)
              .join('\n')
              .trim()
          } else if (submitted && event.type === 'agent_settled') {
            settled = true
            if (event.aborted || error)
              finish(failed('Pi 실행이 종료됐습니다. 로그인, 사용 한도 및 작업 상태를 확인하세요.'))
            else finish(answer ? { state: 'idle', answers: [{ requestId, text: answer }] } : idle)
          }
        } catch {
          finish()
        }
      }
      if (buffer.length > 32_000_000) finish()
    })
    write({ type: 'get_state', id: 'ready' })
  }
  progress(id: string) {
    for (const t of this.#turns.values()) if (t.live.requestId === id) return t.live.stream()
  }
  async read(session: string) {
    const turn = this.#turns.get(session)
    if (turn?.status.state === 'idle') this.#turns.delete(session)
    return turn?.status ?? idle
  }
  async stop(session: string) {
    const turn = this.#turns.get(session)
    if (turn?.status.state !== 'working') return false
    turn.abort()
    await turn.closed
    this.#turns.delete(session)
    return true
  }
  async close() {
    await Promise.all(Array.from(this.#turns.keys(), (id) => this.stop(id)))
  }
}
