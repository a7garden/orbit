import { fork } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { accessSync, constants, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { PiCatalog } from '../shared/pi.ts'
import { LiveTurn } from './progress.ts'
import type { AgentRuntime } from './runtime.ts'
import { InputError } from './input-error.ts'
import type { PageBridge, PageCall, PageReply } from './page-bridge.ts'

type Options = { preview?: NodeJS.ProcessEnv; env?: NodeJS.ProcessEnv; noTools?: boolean }
type Status = Awaited<ReturnType<AgentRuntime['read']>>
type Turn = { live: LiveTurn; status: Status; abort: (pause?: boolean) => void; closed: Promise<void> }
const idle: Status = { state: 'idle', answers: [] }
export type Job =
  | { type: 'catalog' }
  | {
      type: 'turn'
      dir: string
      id: string
      requestId: string
      text: string
      selected?: string | null
      discussion: boolean
      noTools: boolean
      durable: boolean
      attempt: number
      recover: boolean
      pageTools?: PageBridge['tools']
      tools?: import('../shared/model.ts').CodingTool[]
    }
export type Reply =
  | PageCall
  | { type: 'catalog'; value: PiCatalog }
  | { type: 'ready' }
  | { type: 'progress'; event: Parameters<LiveTurn['accept']>[0] }
  | { type: 'result'; value: Status }

// Keep each SDK invocation's cwd, extensions and cancellation independent of the host.
export class LocalPi implements AgentRuntime {
  #dir: string
  #options: Options
  #turns = new Map<string, Turn>()
  #workers = new Set<ReturnType<typeof fork>>()
  constructor(directory: string, options: Options = {}) {
    this.#options = options
    this.#dir = directory
    mkdirSync(directory, { recursive: true, mode: 0o700 })
  }
  #worker(cwd: string, job: Job) {
    const { ORBIT_SERVE_HOST, ORBIT_SERVE_LOGIN, ...env } =
      this.#options.preview ?? this.#options.env ?? process.env
    const child = fork(join(import.meta.dirname, 'sdk-worker.ts'), [], {
      cwd,
      env,
      execArgv: [],
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    })
    this.#workers.add(child)
    child.once('close', () => this.#workers.delete(child))
    child.on('error', () => child.kill('SIGKILL'))
    child.send({ job, preview: !!this.#options.preview })
    return child
  }
  #catalog?: { at: number; value: Promise<PiCatalog> }
  async catalog(refresh = false) {
    if (!refresh && this.#catalog && Date.now() - this.#catalog.at < 120000) return this.#catalog.value
    const value = new Promise<PiCatalog>((resolve, reject) => {
      const child = this.#worker(this.#dir, { type: 'catalog' })
      const timeout = setTimeout(() => child.kill('SIGKILL'), 15000)
      child.on('message', (reply: Reply) => {
        if (reply.type === 'catalog') resolve(reply.value)
      })
      child.once('close', () => {
        clearTimeout(timeout)
        reject(Error('Pi 목록을 가져오지 못했습니다.'))
      })
    })
    this.#catalog = { at: Date.now(), value }
    try {
      return await value
    } catch (err) {
      if (this.#catalog?.value === value) this.#catalog = undefined
      throw err
    }
  }
  async open() {
    const id = randomUUID()
    mkdirSync(join(this.#dir, id), { mode: 0o700 })
    return 'pi:durable:' + id
  }
  async send(
    session: string,
    requestId: string,
    text: string,
    folder: string,
    selected?: string | null,
    discussion = false,
    attempt = 0,
    recover = false,
    tools?: import('../shared/model.ts').CodingTool[],
    pages?: PageBridge,
  ) {
    const durable = session.startsWith('pi:durable:')
    const id = session.slice(durable ? 11 : 3)
    if (
      !/^pi:(?:durable:)?[0-9a-f-]{36}$/.test(session) ||
      (recover && !durable) ||
      this.#turns.get(session)?.status.state === 'working'
    )
      throw Error('Invalid or active local session')
    const dir = join(this.#dir, id)
    accessSync(dir, constants.W_OK)
    const bridge =
      durable && !discussion && !this.#options.preview && !this.#options.noTools ? pages : undefined
    const child = this.#worker(folder, {
      type: 'turn',
      id,
      dir,
      requestId,
      text,
      selected,
      discussion,
      noTools: !!this.#options.noTools,
      durable,
      attempt,
      recover,
      tools,
      pageTools: bridge?.tools,
    })
    const live = new LiveTurn(requestId)
    const closed = Promise.withResolvers<void>()
    let final: Status = recover
      ? idle
      : { ...idle, failure: 'Pi를 시작하지 못했습니다. 로그인과 세션 파일을 확인하세요.' }
    let force: NodeJS.Timeout | undefined
    const startup = setTimeout(() => child.kill('SIGKILL'), 45000)
    const turn: Turn = {
      live,
      status: { state: 'working', answers: [] },
      closed: closed.promise,
      abort: (pause) => {
        if (force) return
        child.kill(pause && durable ? 'SIGINT' : 'SIGTERM')
        force = setTimeout(() => child.kill('SIGKILL'), 6000)
      },
    }
    this.#turns.set(session, turn)
    child.on('message', (reply: Reply) => {
      if (reply.type === 'page-tool') {
        const response: PageReply = { type: 'page-result', task: reply.task }
        try {
          if (!bridge || force || !bridge.tools.includes(reply.tool))
            throw new InputError('작업 페이지 권한이 없습니다.')
          response.result = bridge.invoke(reply)
        } catch (err) {
          response.error = err instanceof InputError ? err.message : '작업 페이지 요청을 처리하지 못했습니다.'
        }
        if (child.connected) child.send(response)
      } else if (reply.type === 'ready') {
        clearTimeout(startup)
        // An interrupted submission must not be reported as a safely retryable error.
        final = idle
      } else if (reply.type === 'progress') live.accept(reply.event)
      else if (reply.type === 'result') final = reply.value
    })
    child.once('close', () => {
      clearTimeout(startup)
      clearTimeout(force)
      turn.status = final
      live.close()
      closed.resolve()
    })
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
    await Promise.all(
      Array.from(this.#turns.values(), (turn) => {
        if (turn.status.state === 'working') turn.abort(true)
        return turn.closed
      }),
    )
    for (const child of this.#workers) child.kill('SIGKILL')
  }
}
