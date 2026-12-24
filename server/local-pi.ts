import { fork } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import {
  accessSync,
  constants,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  existsSync,
  rmSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import type { PiCatalog } from '../shared/pi.ts'
import { restrictedOptions } from './worker-policy.ts'
import { SessionWorkers, workerScope } from './session-workers.ts'
import { LiveTurn } from './progress.ts'
import type { AgentRuntime, TurnOptions } from './runtime.ts'
import { InputError } from './input-error.ts'
import type { PageBridge, PageCall, PageReply } from './page-bridge.ts'

type Options = { preview?: NodeJS.ProcessEnv; env?: NodeJS.ProcessEnv; noTools?: boolean }
type Status = Awaited<ReturnType<AgentRuntime['read']>>
type Turn = {
  steer?: (request: string, prompt: string) => Promise<boolean | undefined>
  live: LiveTurn
  status: Status
  abort: (pause?: boolean) => void
  closed: Promise<void>
}
const idle: Status = { state: 'idle', answers: [] }
export type Job =
  | { type: 'title'; model: string; prompt: string }
  | { type: 'catalog' }
  | (TurnOptions & {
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
      interactive?: boolean
      pageTools?: PageBridge['tools']
      connector?: boolean
      tools?: import('../shared/model.ts').CodingTool[]
    })
export type Reply =
  | { type: 'question'; task: string; question: import('../shared/interaction.ts').Question }
  | { type: 'dismiss'; task: string }
  | { type: 'title'; value: string }
  | PageCall
  | { type: 'catalog'; value: PiCatalog }
  | { type: 'ready' }
  | { type: 'steerable'; enabled: boolean }
  | { type: 'steered'; request: string; accepted?: boolean }
  | { type: 'progress'; event: Parameters<LiveTurn['accept']>[0] }
  | { type: 'result'; value: Status }

// SDK and catalog jobs are single use. Durable subprocesses belong to one session and cwd.
export class LocalPi implements AgentRuntime {
  #dir: string
  #options: Options
  #turns = new Map<string, Turn>()
  #pool = new SessionWorkers()
  #closing = false
  setIdleSeconds(seconds: number) {
    this.#pool.setTTL(seconds * 1000)
  }
  idleWorker(session: string) {
    return this.#pool.pid(session)
  }
  #workers = new Set<ReturnType<typeof fork>>()
  constructor(directory: string, options: Options = {}) {
    this.#options = options
    this.#dir = directory
    mkdirSync(directory, { recursive: true, mode: 0o700 })
  }
  #worker(cwd: string, restrictedSession?: string) {
    if (this.#closing) throw Error('Runtime closed')
    const { ORBIT_SERVE_HOST, ORBIT_SERVE_LOGIN, ...env } =
      this.#options.preview ?? this.#options.env ?? process.env
    if (restrictedSession) {
      if (env.PI_CODING_AGENT_DIR && existsSync(env.PI_CODING_AGENT_DIR))
        env.PI_CODING_AGENT_DIR = realpathSync(env.PI_CODING_AGENT_DIR)
      for (const key of Object.keys(env))
        if (/^(ORBIT_|DYLD_|LD_PRELOAD|NODE_OPTIONS|NODE_PATH|NODE_V8_COVERAGE)/.test(key)) delete env[key]
    }
    const child = fork(join(import.meta.dirname, 'sdk-worker.ts'), [], {
      cwd,
      env,
      execArgv: restrictedSession ? restrictedOptions(restrictedSession, env) : [],
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    })
    this.#workers.add(child)
    child.once('close', () => this.#workers.delete(child))
    child.on('error', () => child.kill('SIGKILL'))
    return child
  }
  async title(model: string, prompt: string) {
    if (this.#options.preview && model !== 'offline/orbit-model') return ''
    const dir = mkdtempSync(join(this.#dir, '.title-'))
    try {
      return await new Promise<string>((resolve) => {
        const child = this.#worker(dir, dir)
        const timer = setTimeout(() => child.kill('SIGKILL'), 25000)
        let title = ''
        child.on('message', (reply: Reply) => {
          if (reply.type === 'title') title = reply.value
        })
        child.once('close', () => {
          clearTimeout(timer)
          resolve(title)
        })
        child.send({ job: { type: 'title', model, prompt }, preview: !!this.#options.preview })
      })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
  #catalog?: { at: number; value: Promise<PiCatalog> }
  async catalog(refresh = false) {
    if (!refresh && this.#catalog && Date.now() - this.#catalog.at < 120000) return this.#catalog.value
    const value = new Promise<PiCatalog>((resolve, reject) => {
      const child = this.#worker(this.#dir)
      child.send({ job: { type: 'catalog' }, preview: !!this.#options.preview })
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
  // A relocated project keeps its conversations; only the recorded folder changes.
  relocate(sessions: readonly string[], folder: string) {
    for (const session of sessions) {
      if (!session.startsWith('pi:durable:')) continue
      const marker = join(this.#dir, session.slice(11), '.submitted')
      if (!existsSync(marker)) continue
      try {
        const identity = JSON.parse(readFileSync(marker, 'utf8'))
        if (identity && typeof identity.cwd === 'string')
          writeFileSync(marker, JSON.stringify({ ...identity, cwd: folder }), { mode: 0o600 })
      } catch {
        /* a marker that is not ours is left alone */
      }
    }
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
    options?: TurnOptions,
  ) {
    const durable = session.startsWith('pi:durable:')
    const id = session.slice(durable ? 11 : 3)
    if (
      this.#closing ||
      !/^pi:(?:durable:)?[0-9a-f-]{36}$/.test(session) ||
      (recover && !durable) ||
      this.#turns.get(session)?.status.state === 'working'
    )
      throw Error('Invalid or active local session')
    const dir = join(this.#dir, id)
    accessSync(dir, constants.W_OK)
    const bridge =
      durable && !discussion && !this.#options.preview && !this.#options.noTools ? pages : undefined
    const scope = durable ? workerScope(folder, discussion) : ''
    const child =
      (durable ? this.#pool.take(session, scope) : undefined) ??
      this.#worker(folder, discussion || this.#options.preview ? dir : undefined)
    const token = randomUUID()
    const { ask, onSteerable, ...serialized } = options ?? {}
    const directions = new Map<string, (value?: boolean) => void>()
    const prompts = new Map<string, AbortController>()
    const job: Job = {
      type: 'turn',
      interactive: !!ask && !discussion && !this.#options.preview,
      id,
      dir,
      requestId,
      text,
      ...serialized,
      selected,
      discussion,
      noTools: !!this.#options.noTools,
      durable,
      attempt,
      recover,
      tools,
      pageTools: bridge?.tools,
      connector: !!bridge?.connector,
    }
    const live = new LiveTurn(requestId)
    const closed = Promise.withResolvers<void>()
    let final: Status = recover
      ? idle
      : { ...idle, failure: 'Pi를 시작하지 못했습니다. 로그인과 세션 파일을 확인하세요.' }
    let force: NodeJS.Timeout | undefined
    let ready = false
    let startup = setTimeout(() => child.kill('SIGKILL'), 45000)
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
    const receive = (reply: Reply & { token?: string }) => {
      if (reply.token !== token) return
      if (reply.type === 'steerable') {
        if (!reply.enabled) {
          turn.steer = undefined
          onSteerable?.()
          return
        }
        if (!durable || discussion || recover || attempt || bridge?.connector || force) return
        turn.steer = (request, prompt) =>
          new Promise((resolve) => {
            if (force || !child.connected || directions.size) return resolve(false)
            const timer = setTimeout(() => finish(), 10000)
            function finish(accepted?: boolean) {
              clearTimeout(timer)
              directions.delete(request)
              resolve(accepted)
            }
            directions.set(request, finish)
            try {
              child.send({ type: 'steer', token, request, prompt }, (error) => {
                if (error) finish()
              })
            } catch {
              finish()
            }
          })
        onSteerable?.()
        return
      }
      if (reply.type === 'steered') {
        directions.get(reply.request)?.(reply.accepted)
        return
      }
      if (reply.type === 'dismiss') {
        prompts.get(reply.task)?.abort()
        return
      }
      if (reply.type === 'question') {
        // A startup extension can prompt before the worker reports ready.
        if (job.interactive) clearTimeout(startup)
        const controller = new AbortController()
        prompts.set(reply.task, controller)
        const result =
          job.interactive && ask && !force ? ask(reply.question, controller.signal) : Promise.resolve(null)
        void result
          .catch(() => null)
          .then((value) => {
            if (prompts.delete(reply.task) && child.connected && !force) {
              if (!ready && !prompts.size && job.interactive)
                startup = setTimeout(() => child.kill('SIGKILL'), 45000)
              child.send({ type: 'answer', token, task: reply.task, value })
            }
          })
        return
      }
      if (reply.type === 'page-tool') {
        const response: PageReply = { type: 'page-result', task: reply.task }
        if (reply.tool === 'orbit_mcp') {
          if (
            !bridge?.connector ||
            force ||
            !reply.args ||
            typeof reply.args !== 'object' ||
            Object.keys(reply.args).length
          ) {
            if (child.connected) child.send({ ...response, token, error: 'MCP 권한이 없습니다.' })
            return
          }
          void bridge
            .connector()
            .then(
              (result) => {
                response.result = result
              },
              () => {
                response.error = 'MCP 조회를 완료하지 못했습니다.'
              },
            )
            .finally(() => {
              if (child.connected && !force) child.send({ ...response, token })
            })
          return
        }
        try {
          if (!bridge || force || !bridge.tools.includes(reply.tool))
            throw new InputError('작업 페이지 권한이 없습니다.')
          response.result = bridge.invoke(reply)
        } catch (err) {
          response.error = err instanceof InputError ? err.message : '작업 페이지 요청을 처리하지 못했습니다.'
        }
        if (child.connected) child.send({ ...response, token })
      } else if (reply.type === 'ready') {
        ready = true
        clearTimeout(startup)
        // An interrupted submission must not be reported as a safely retryable error.
        final = idle
      } else if (reply.type === 'progress') live.accept(reply.event)
      else if (reply.type === 'result') {
        final = reply.value
        if (durable && !force && !this.#closing && !final.failure) {
          this.#pool.park(session, scope, child)
          finish()
        } else if (durable) child.kill('SIGKILL')
      }
    }
    const finish = () => {
      turn.steer = undefined
      for (const complete of directions.values()) complete()
      for (const prompt of prompts.values()) prompt.abort()
      prompts.clear()
      child.off('message', receive)
      child.off('close', finish)
      clearTimeout(startup)
      clearTimeout(force)
      turn.status = final
      live.close()
      closed.resolve()
    }
    child.on('message', receive)
    child.once('close', finish)
    child.send({ job, preview: !!this.#options.preview, token })
  }
  canSteer(id: string) {
    for (const t of this.#turns.values()) if (t.live.requestId === id) return !!t.steer
    return false
  }
  async steer(id: string, request: string, prompt: string) {
    for (const t of this.#turns.values())
      if (t.live.requestId === id && t.steer) return t.steer(request, prompt)
    return false
  }
  activity(id: string) {
    for (const t of this.#turns.values()) if (t.live.requestId === id) return t.live.summary(true)
  }
  progress(id: string, incremental = false) {
    for (const t of this.#turns.values()) if (t.live.requestId === id) return t.live.stream(incremental)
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
    if (this.#turns.get(session) === turn) this.#turns.delete(session)
    return true
  }
  async close() {
    this.#closing = true
    this.#pool.clear()
    await Promise.all(
      Array.from(this.#turns.values(), (turn) => {
        if (turn.status.state === 'working') turn.abort(true)
        return turn.closed
      }),
    )
    await Promise.all(
      Array.from(
        this.#workers,
        (child) =>
          new Promise<void>((done) => {
            child.once('close', () => done())
            child.kill('SIGKILL')
          }),
      ),
    )
  }
}
