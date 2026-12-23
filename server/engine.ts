import { widgetGuide } from '../shared/intelligence.ts'
import { listFolder } from './tree.ts'
import { cuaReady, type Tools } from './tools.ts'
import { mkdirSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { InputError, type Workspace } from '../workspace.ts'
import type { Command, Run, View } from '../shared/model.ts'
import type { AgentRuntime } from './runtime.ts'

const unknown =
  '전송 또는 결과를 확인하지 못했습니다. 중복 실행을 막기 위해 재전송하지 않았습니다. Pi 작업 상태를 확인하세요.'

export class Engine {
  #db: Workspace
  #runtime: AgentRuntime | undefined
  #root: string
  #changed: () => void
  tools?: Tools
  #browser?: (id: string) => Promise<string>
  #timer?: NodeJS.Timeout
  #checking = new Map<string, Promise<void>>()
  #idle = new Set<string>()
  #stopping = new Set<string>()
  #closed = false
  readonly mode: View['mode']
  readonly instance = randomUUID()
  readonly deployment?: import('./deployment.ts').Deployment
  rollout() {
    return {
      mode: this.mode,
      release: this.deployment?.release,
      held: !!this.deployment?.held,
      panels: this.deployment?.panels ?? 0,
      working:
        this.#db.agentsRunning() ||
        this.#db.inFlight().length > 0 ||
        this.#checking.size > 0 ||
        this.#stopping.size > 0,
    }
  }

  constructor(
    db: Workspace,
    root: string,
    runtime?: AgentRuntime,
    changed: () => void = () => {},
    preview = false,
    browser?: (id: string) => Promise<string>,
    deployment?: import('./deployment.ts').Deployment,
  ) {
    this.deployment = deployment
    this.#browser = browser
    this.#db = db
    this.#runtime = runtime
    this.#root = root
    this.#changed = changed
    this.mode = preview ? 'preview' : runtime ? 'pi' : 'offline'
  }
  async catalog(refresh = false) {
    if (!this.#runtime?.catalog) throw new InputError('로컬 Pi 모드에서 사용할 수 있습니다.')
    return this.#runtime.catalog(refresh)
  }
  picture(id: string) {
    return this.#db.picture(id)
  }
  progress(id: string) {
    return this.#runtime?.progress?.(id)
  }
  agentJobs(project: string, before?: string) {
    return this.#db.agentJobs(project, before)
  }
  agentJob(project: string, id: string, brief: boolean) {
    return this.#db.agentJob(project, id, brief)
  }
  history(project: string, before?: number, after?: number) {
    return this.#db.history(project, before, after)
  }
  rules(project: string) {
    return this.#db.rules(project)
  }
  drafts(project: string, request?: string) {
    return this.#db.drafts(project, request)
  }
  pluginRelease(project: string, id: string, version: number) {
    return this.#db.pluginRelease(project, id, version)
  }
  plugins(project: string) {
    return this.#db.plugins(project)
  }
  actions(id: string) {
    return this.#db.actions(id)
  }
  search(project: string, q: string, offset: number) {
    return this.#db.search(project, q, offset)
  }
  page(id: string) {
    return this.#db.page(id)
  }
  inspect(project: string, app: string, action: string) {
    return this.#db.inspect(project, app, action)
  }
  apps(project: string, app?: string, action?: string) {
    return this.#db.apps(project, app, action)
  }
  folder(id: string, path: string) {
    return listFolder(this.#db.project(id).folder, path)
  }
  view(limit?: number, thread?: string) {
    return {
      ...this.#db.view(this.mode, limit, thread),
      tools: this.tools,
      release: this.deployment?.held ? undefined : this.deployment?.release,
    }
  }

  start() {
    if (this.#timer) return
    this.#db.recoverAgents()
    if (!this.#runtime) return
    // A shutdown between the durable send and its acknowledgement is ambiguous.
    // Do not start a second copy. A confirmed running turn is observed, not replayed.
    for (const row of this.#db.inFlight()) {
      const session = this.#db.session(row)
      if (session?.startsWith('pi:durable:')) {
        try {
          const folder = this.#db.executionFolder(row, this.#root)
          const isolated = !!this.#db.isolated(row)
          this.#db.running(row.id)
          this.#track(
            row,
            this.#runtime
              .send(
                session,
                row.id,
                '',
                folder,
                undefined,
                isolated || !!row.speaker,
                row.attempts,
                true,
                isolated ? [] : this.#db.codingTools(this.#db.target(row.thread).project),
                this.mode === 'pi' ? this.#db.pageBridge(row, session, this.#changed) : undefined,
              )
              .catch(() => this.#uncertain(row)),
          )
        } catch {
          this.#uncertain(row)
        }
      } else if (row.phase === 'starting') {
        this.#db.finish(row.id, 'uncertain', unknown)
        this.#db.execute({ type: 'thread.pause', id: row.thread, paused: true })
      }
    }
    this.tick()
    this.#timer = setInterval(() => this.tick(), 1000)
  }

  async execute(command: Command) {
    if (this.#closed) throw new InputError('서버가 종료 중입니다.')
    if (command.type === 'agent.start' && this.mode === 'preview')
      throw new InputError('미리보기에서는 외부 프로세스를 실행할 수 없습니다.')
    if (
      command.type === 'model.pick' &&
      command.model &&
      !(await this.catalog()).models.some((m) => m.key === command.model)
    ) {
      throw new InputError('선택한 Pi 모델을 사용할 수 없습니다.')
    }
    const nativeApp =
      command.type === 'message.send'
        ? command.nativeApp
        : command.type === 'run.review' && command.decision === 'approve'
          ? this.#db.run(command.id).native_app
          : null
    if (nativeApp && (!this.tools?.cua || !this.tools.cuaReady || this.mode !== 'pi')) {
      throw new InputError('이 서버에서 Cua Driver를 사용할 수 없습니다.')
    }
    if (
      !this.#runtime &&
      (command.type === 'message.send' ||
        command.type === 'studio.generate' ||
        command.type === 'app.run' ||
        command.type === 'automation.run' ||
        (command.type === 'run.review' && command.decision === 'approve'))
    ) {
      throw new InputError('Pi를 연결한 뒤 실행하세요.')
    }
    // Recheck after any awaited model or permission lookup, before the write.
    if (this.#closed || this.deployment?.held)
      throw new InputError('업데이트 중입니다. 잠시 뒤 다시 시도하세요.')
    if (command.type === 'run.cancel' && this.#db.run(command.id).phase === 'running') {
      await this.#stop(this.#db.run(command.id))
      return command.id
    }
    const id = this.#db.execute(command)
    this.#changed()
    if (command.type === 'room.stop') {
      const current = this.#db.inFlight().find((r) => r.round_id === command.round)
      if (current) await this.#stop(current)
    }
    if (this.#timer) this.tick()
    return id
  }

  tick(now = Date.now()) {
    if (!this.#runtime || this.#closed || this.deployment?.held) return
    if (this.#db.expireWaits(now)) this.#changed()
    if (this.#db.schedule(now).length) this.#changed()
    const rows = this.#db.inFlight()
    for (const row of rows) {
      if (row.phase === 'running' && !this.#checking.has(row.id) && !this.#stopping.has(row.id)) {
        this.#track(row, this.#observe(row))
      }
    }
    for (let slots = 3 - rows.length; slots > 0; slots--) {
      const row = this.#db.claim(now)
      if (!row) break
      this.#changed()
      this.#track(row, this.#dispatch(row))
    }
  }

  #track(row: Run, task: Promise<void>) {
    this.#checking.set(
      row.id,
      task.finally(() => this.#checking.delete(row.id)),
    )
  }

  async #dispatch(row: Run) {
    const runtime = this.#runtime!
    let sending = false
    try {
      if (row.native_app && !(await cuaReady()))
        throw new InputError('Cua Driver의 손쉬운 사용 및 화면 기록 권한을 확인하세요.')
      const thread = this.#db.target(row.thread)
      const isolated = !!this.#db.isolated(row)
      const folder = this.#db.executionFolder(row, this.#root)
      if (!thread.project) mkdirSync(folder, { recursive: true, mode: 0o700 })
      const history = this.#db.roomHistory(row)
      const existing = this.#db.session(row)
      let session = existing
      if (!session) {
        session = await runtime.open(
          row.speaker_name ? thread.name + ' · ' + row.speaker_name : thread.name,
          folder,
        )
        this.#db.bindRun(row, session)
      }
      const extra =
        isolated || row.automation || row.native_app || row.speaker ? '' : await this.#browser?.(thread.id)
      const guide = !isolated && !row.automation && !row.native_app && thread.main ? this.#db.mainGuide() : ''
      const ui = !isolated && this.#db.intelligence() && !row.automation && !row.native_app ? widgetGuide : ''
      const context = [row.context, extra, guide, ui, history].filter(Boolean).join('\n\n')
      let text = context ? context + '\n\n[요청]\n' + row.prompt : row.prompt
      let model = row.model
      if (this.mode === 'pi') {
        if (!model && existing && !existing.startsWith('pi:durable:') && runtime.catalog)
          model = (await this.catalog()).defaultModel || null
        if (row.attempts) {
          text =
            context +
            '\n\n[사용 한도 복구]\n바로 앞에서 사용 한도로 중단된 요청을 이 세션에서 이어서 완료하세요. 이미 실행한 작업을 반복하지 말고 상태가 불명확하면 확인을 요청하세요. 이전 요청이 보이지 않으면 임의로 실행하지 마세요.'
        } else if (
          !isolated &&
          !row.speaker &&
          !row.automation &&
          !row.native_app &&
          row.prompt.startsWith('/')
        ) {
          const key = row.prompt.slice(1).split(/\s/, 1)[0]
          if ((await this.catalog()).commands.some((c) => c.name === key))
            text = row.prompt + (context ? '\n\n' + context : '')
        }
      }
      sending = true
      await runtime.send(
        session,
        row.id,
        text,
        folder,
        model,
        isolated || !!row.speaker,
        row.attempts,
        false,
        isolated ? [] : this.#db.codingTools(thread.project),
        this.mode === 'pi' ? this.#db.pageBridge(row, session, this.#changed) : undefined,
      )
      this.#db.running(row.id)
    } catch (error) {
      if (sending) this.#uncertain(row)
      else
        this.#db.finish(
          row.id,
          'failed',
          error instanceof InputError
            ? error.message
            : 'Pi 세션을 열 수 없습니다. 실행 설정과 작업 폴더를 확인하세요.',
        )
    }
    this.#changed()
  }

  #uncertain(row: Run) {
    if (this.#db.finish(row.id, 'uncertain', unknown)) {
      this.#db.execute({ type: 'thread.pause', id: row.thread, paused: true })
    }
  }

  async #observe(row: Run, stopping = false) {
    try {
      const session = this.#db.session(row)
      if (!session) throw new Error('Missing session')
      const { state, answers, failure, reset, stats, quota } = await this.#runtime!.read(session)
      const answer = answers.findLast((a) => a.requestId === row.id)
      if (state === 'working') {
        this.#idle.delete(row.id)
        return
      }
      this.#db.recordUsage(row.speaker ? row.thread + ':' + row.speaker : row.thread, stats, quota)
      if (
        !stopping &&
        failure &&
        reset &&
        this.mode === 'pi' &&
        this.#db.waitForLimit(row.id, reset, Date.now(), stats?.model)
      ) {
        this.#idle.delete(row.id)
        this.#changed()
        return
      }
      if (failure) this.#db.finish(row.id, 'failed', failure)
      else if (answer) this.#db.finish(row.id, 'done', answer.text)
      else if (!this.#idle.has(row.id)) {
        this.#idle.add(row.id)
        return
      } else this.#uncertain(row)
    } catch {
      this.#uncertain(row)
    }
    this.#idle.delete(row.id)
    this.#changed()
  }

  async #stop(row: Run) {
    if (this.#stopping.has(row.id) || !this.#runtime) throw new InputError('중단 요청을 확인할 수 없습니다.')
    this.#stopping.add(row.id)
    try {
      await this.#checking.get(row.id)
      const phase = this.#db.run(row.id).phase
      if (phase === 'queued' && row.round_id) {
        this.#db.execute({ type: 'run.cancel', id: row.id })
        this.#changed()
        return
      }
      if (phase !== 'running') return
      const session = this.#db.session(row)
      if (!session) throw new InputError('중단 여부를 확인할 수 없습니다.')
      if (!(await this.#runtime.stop(session))) {
        // The provider can finish between the previous observation and Stop.
        // Keep that answer instead of reporting a spurious cancellation failure.
        await this.#observe(row, true)
        if (this.#db.run(row.id).phase === 'running') throw new InputError('중단 여부를 확인할 수 없습니다.')
        return
      }
      this.#db.finish(row.id, 'cancelled', null)
      this.#idle.delete(row.id)
      this.#changed()
    } finally {
      this.#stopping.delete(row.id)
    }
  }

  async settle() {
    await Promise.all(this.#checking.values())
  }
  async close() {
    this.#closed = true
    clearInterval(this.#timer)
    await this.settle()
  }
}
