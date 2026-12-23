import { createHash, randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { AgentJob } from '../shared/agents.ts'
import type { Command } from '../shared/model.ts'
import type { ProjectApps } from './project-apps.ts'
import type { EventHub } from './events.ts'
import { InputError } from './input-error.ts'

type Action = Exclude<Extract<Command, { type: `agent.${string}` }>, { type: 'agent.forward' }>
const fields =
  'id,project,agent,phase,created,started,finished,revision,session,code,prompt,result,interactive,page,page_revision AS pageRevision,source,resume'
const hash = (lease: string) => createHash('sha256').update(lease).digest('hex')
const unavailable = () => new InputError('외부 작업의 상태, 프로젝트와 버전을 확인하세요.')
export class AgentJobs {
  #db: DatabaseSync
  #apps: ProjectApps
  #events: EventHub
  #read: (project: string) => boolean
  constructor(db: DatabaseSync, apps: ProjectApps, events: EventHub, read: (project: string) => boolean) {
    this.#db = db
    this.#apps = apps
    this.#events = events
    this.#read = read
  }
  list(project: string, before?: string) {
    const result = this.#db
      .prepare(
        `SELECT ${fields} FROM agent_jobs WHERE project=? AND (? IS NULL OR rowid<(SELECT rowid FROM agent_jobs WHERE project=? AND id=?)) ORDER BY rowid DESC LIMIT 31`,
      )
      .all(project, before ?? null, project, before ?? null) as unknown as AgentJob[]
    const jobs = result.slice(0, 30)
    return { jobs, next: result.length > 30 ? jobs.at(-1)?.id : null }
  }
  get(project: string, id: string) {
    const row = this.#db
      .prepare(`SELECT ${fields} FROM agent_jobs WHERE project=? AND id=?`)
      .get(project, id) as unknown as AgentJob | undefined
    if (!row) throw unavailable()
    return row
  }
  #page(project: string, id: string, revision: string) {
    if (!this.#read(project)) throw new InputError('작업 페이지 조회 권한이 필요합니다.')
    const page = this.#apps.page(id)
    if (
      page.project !== project ||
      page.revision !== revision ||
      this.#apps.packages.grants(project).get(page.app)?.read === false
    )
      throw new InputError('공유할 페이지의 권한과 버전을 확인하세요.')
    // Live host projections can change independently of the revision. Only transmit saved item state.
    if ((page.live && page.definition.kind !== 'records') || page.definition.kind === 'prompt')
      throw new InputError('저장된 항목이 있는 페이지를 선택하세요.')
    const snapshot = {
      id,
      name: page.name,
      app: page.app,
      action: page.action,
      revision,
      definition: page.definition,
      items: page.items,
    }
    if (Buffer.byteLength(JSON.stringify(snapshot)) > 65536)
      throw new InputError('공유할 페이지가 64 KiB를 초과합니다.')
    return snapshot
  }
  brief(project: string, id: string) {
    const job = this.get(project, id)
    const snapshot =
      job.page && job.pageRevision ? this.#page(project, job.page, job.pageRevision) : undefined
    const prior = job.resume ? this.get(project, job.resume) : undefined
    const source = job.source ? this.get(project, job.source) : undefined
    return { job, snapshot, session: prior?.session, previous: source?.result }
  }
  #emit(job: AgentJob, at: number, topic: string) {
    this.#events.emit({
      project: job.project,
      subject: job.id,
      topic: 'agent.' + topic,
      operation: job.agent,
      actor: 'adapter',
      at,
    })
  }
  recover(now: number) {
    // A host restart cannot prove the external terminal stopped. Do not retry or signal an arbitrary PID.
    const rows = this.#db
      .prepare("SELECT project,id FROM agent_jobs WHERE phase IN ('running','stopping')")
      .all()
    for (const row of rows) {
      const job = this.get(String(row.project), String(row.id))
      this.#db
        .prepare("UPDATE agent_jobs SET phase='uncertain',lease=NULL,revision=?,finished=? WHERE id=?")
        .run(randomUUID(), now, job.id)
      this.#emit(job, now, 'uncertain')
    }
  }
  change(c: Action, at: number) {
    const { project } = c
    if (c.type === 'agent.delegate') {
      if (c.page) this.#page(project, c.page, c.pageRevision!)
      if (c.source && !this.get(project, c.source).result) throw unavailable()
      if (c.resume) {
        const parent = this.get(project, c.resume)
        if (parent.phase !== 'done' || parent.interactive || !parent.session || parent.agent !== c.agent)
          throw unavailable()
        if (
          this.#db
            .prepare("SELECT 1 FROM agent_jobs WHERE resume=? AND phase NOT IN ('cancelled','failed')")
            .get(c.resume)
        )
          throw new InputError('최근 세션의 마지막 작업에서 이어서 요청하세요.')
      }
      this.#db
        .prepare(
          `INSERT INTO agent_jobs(id,project,agent,phase,created,revision,prompt,interactive,page,page_revision,source,resume) VALUES(?,?,?,'queued',?,?,?,?,?,?,?,?)`,
        )
        .run(
          c.request,
          project,
          c.agent,
          at,
          randomUUID(),
          c.prompt,
          Number(!!c.interactive),
          c.page ?? null,
          c.pageRevision ?? null,
          c.source ?? null,
          c.resume ?? null,
        )
      this.#emit(this.get(project, c.request), at, 'created')
      return c.request
    }
    const job = this.get(project, c.id)
    if (c.type === 'agent.finish') {
      if (
        !['running', 'stopping'].includes(job.phase) ||
        !this.#db.prepare('SELECT 1 FROM agent_jobs WHERE id=? AND lease=?').get(c.id, hash(c.lease))
      )
        throw unavailable()
      const phase =
        job.phase === 'stopping'
          ? 'cancelled'
          : c.code === 0 && (job.interactive || c.result?.trim())
            ? 'done'
            : 'failed'
      if (c.session && job.resume && this.get(project, job.resume).session !== c.session) throw unavailable()
      if (
        c.session &&
        !job.resume &&
        this.#db.prepare('SELECT 1 FROM agent_jobs WHERE agent=? AND session=?').get(job.agent, c.session)
      )
        throw new InputError('다른 작업에서 사용한 세션입니다.')
      this.#db
        .prepare(
          'UPDATE agent_jobs SET phase=?,code=?,session=?,result=?,lease=NULL,revision=?,finished=? WHERE id=?',
        )
        .run(
          phase,
          c.code,
          phase === 'done' ? (c.session ?? null) : null,
          phase === 'done' ? (c.result ?? null) : null,
          randomUUID(),
          at,
          c.id,
        )
      this.#emit(job, at, phase)
    } else {
      if (job.revision !== c.revision) throw unavailable()
      if (c.type === 'agent.start') {
        if (job.phase !== 'queued') throw unavailable()
        this.brief(project, job.id)
        this.#db
          .prepare("UPDATE agent_jobs SET phase='running',started=?,lease=?,revision=? WHERE id=?")
          .run(at, hash(c.lease), randomUUID(), job.id)
        this.#emit(job, at, 'running')
      } else {
        if (!['queued', 'running', 'stopping'].includes(job.phase)) throw unavailable()
        const phase =
          job.phase === 'queued' ? 'cancelled' : c.type === 'agent.detach' ? 'uncertain' : 'stopping'
        this.#db
          .prepare(
            "UPDATE agent_jobs SET phase=?,finished=?,revision=?,lease=CASE WHEN ?='stopping' THEN lease ELSE NULL END WHERE id=?",
          )
          .run(phase, phase === 'stopping' ? null : at, randomUUID(), phase, job.id)
        this.#emit(job, at, phase)
      }
    }
    return job.id
  }
}
