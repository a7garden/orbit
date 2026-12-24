import { randomUUID, createHash } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { triggers, type ProjectEvent, type Subscription, type Rule } from '../shared/events.ts'
import type { Command, WorkPage } from '../shared/model.ts'
import type { ThingItems } from '../shared/thing.ts'
import type { ProjectApps } from './project-apps.ts'
import { InputError } from './input-error.ts'
import { fieldSchema } from '../plugins/records/contract.ts'

type Envelope = Omit<ProjectEvent, 'seq'>
type Row = ThingItems[number]
type RuleCommand = Extract<Command, { type: `rule.${string}` }>
type BotTask = (project: string, rule: Rule, event: ProjectEvent) => string
const signature = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')

// One synchronous hop in the source transaction. Only IDs and operation metadata enter the journal.
export class EventHub {
  #db: DatabaseSync
  #apps: ProjectApps
  #bot: BotTask
  constructor(db: DatabaseSync, apps: ProjectApps, bot: BotTask) {
    this.#db = db
    this.#apps = apps
    this.#bot = bot
  }
  history(project: string, before?: number, after?: number) {
    for (const n of [before, after])
      if (n !== undefined && (!Number.isSafeInteger(n) || n < 0))
        throw new InputError('이벤트 커서를 확인하세요.')
    if (before !== undefined && after !== undefined) throw new InputError('조회 방향은 하나만 선택하세요.')
    const rows = this.#db
      .prepare(
        `SELECT * FROM project_events WHERE project=? AND seq>? AND seq<? ORDER BY seq ${after === undefined ? 'DESC' : 'ASC'} LIMIT 51`,
      )
      .all(project, after ?? 0, before ?? Number.MAX_SAFE_INTEGER)
    const events = rows
      .slice(0, 50)
      .map(
        ({ seq, at, topic, actor, subject, details }) =>
          ({ seq, at, topic, actor, subject, project, ...JSON.parse(String(details)) }) as ProjectEvent,
      )
    return { events, next: rows.length > 50 ? events.at(-1)?.seq : null }
  }
  rules(project: string): Subscription[] {
    return this.#db
      .prepare(
        `SELECT s.*,coalesce(r.phase,e.status) AS last,p.at AS at FROM event_rules s LEFT JOIN event_effects e ON e.rule=s.id AND e.event=(SELECT MAX(event) FROM event_effects WHERE rule=s.id) LEFT JOIN runs r ON r.id=e.run LEFT JOIN project_events p ON p.seq=e.event WHERE s.project=? ORDER BY s.rowid DESC`,
      )
      .all(project)
      .map((row) => ({
        id: String(row.id),
        revision: String(row.revision),
        enabled: !!row.enabled,
        rule: JSON.parse(String(row.body)),
        last: row.last ? String(row.last) : undefined,
        at: row.at ? Number(row.at) : undefined,
      }))
  }
  #checkTarget(project: string, rule: Rule) {
    if (
      rule.page &&
      !this.#db.prepare('SELECT 1 FROM project_pages WHERE id=? AND project=?').get(rule.page, project)
    )
      throw new InputError('같은 프로젝트의 원본 페이지를 선택하세요.')
    if (
      rule.thread &&
      !this.#db.prepare('SELECT 1 FROM threads WHERE id=? AND project=?').get(rule.thread, project)
    )
      throw new InputError('같은 프로젝트의 대화를 선택하세요.')
    const { effect } = rule
    if (effect.type === 'bot') {
      if (
        !this.#db
          .prepare("SELECT 1 FROM threads WHERE id=? AND project=? AND kind='staff' AND archived=0")
          .get(effect.thread, project)
      )
        throw new InputError('같은 프로젝트의 봇을 선택하세요.')
      return null
    }
    const dest = this.#apps.page(effect.page)
    if (effect.type === 'plugin') {
      const current = this.#apps.studio.current(project, dest.id)
      if (
        dest.project !== project ||
        dest.id === rule.page ||
        current !== effect.release ||
        !this.#apps.studio.services
          .features(effect.release)
          .methods?.some((m) => m.id === effect.method && m.background)
      )
        throw new InputError('같은 프로젝트의 활성 버전에서 자동화 작업을 선택하세요.')
      return signature([effect.page, effect.release, effect.method])
    }
    if (dest.project !== project || dest.definition.kind !== 'records' || effect.page === rule.page)
      throw new InputError('같은 프로젝트의 다른 플러그인 페이지를 선택하세요.')
    const fields = dest.definition.fields,
      keys = [...Object.keys(effect.values), ...Object.keys(effect.copy ?? {})]
    if (keys.length !== fields.length || fields.some((f) => !keys.includes(f.key)))
      throw new InputError('대상 필드마다 값 또는 연결할 원본 필드를 지정하세요.')
    for (const f of fields)
      if (Object.hasOwn(effect.values, f.key) && !fieldSchema(f).safeParse(effect.values[f.key]).success)
        throw new InputError('대상 필드의 값을 확인하세요.')
    if (effect.copy && !rule.page) throw new InputError('필드를 복사하려면 원본 페이지를 지정하세요.')
    return signature([dest.definition, rule.page ? this.#apps.page(rule.page).definition : null])
  }
  change(c: RuleCommand, at: number) {
    const { project } = c
    const id = c.type === 'rule.add' ? c.request : c.id
    const existing = this.#db.prepare('SELECT * FROM event_rules WHERE id=? AND project=?').get(id, project)
    if (c.type === 'rule.add') {
      const body = JSON.stringify(c.rule)
      if (existing?.body === body) return id
      if (
        existing ||
        this.#db.prepare('SELECT 1 FROM event_rules WHERE project=? LIMIT 1 OFFSET 31').get(project)
      )
        throw new InputError('규칙 ID 또는 프로젝트 한도(32개)를 확인하세요.')
      const target = this.#checkTarget(project, c.rule)
      this.#db
        .prepare('INSERT INTO event_rules VALUES(?,?,?,1,?,?)')
        .run(id, project, body, randomUUID(), target)
    } else {
      if (!existing || c.revision !== existing.revision) throw new InputError('규칙이 변경되었습니다.')
      this.#db
        .prepare(
          "UPDATE runs SET phase='cancelled',unread=0,finished=? WHERE phase IN ('approval','queued') AND id IN (SELECT run FROM event_effects WHERE rule=?)",
        )
        .run(at, id)
      if (c.type === 'rule.remove') this.#db.prepare('DELETE FROM event_rules WHERE id=?').run(id)
      else {
        if (c.enabled && existing.target !== this.#checkTarget(project, JSON.parse(String(existing.body))))
          throw new InputError('페이지 정의가 변경됐습니다. 규칙을 다시 만들어 주세요.')
        this.#db
          .prepare('UPDATE event_rules SET enabled=?,revision=? WHERE id=?')
          .run(Number(c.enabled), randomUUID(), id)
      }
    }
    this.emit({
      project,
      at,
      actor: 'host',
      topic: c.type,
      subject: id,
      operation: c.type === 'rule.toggle' ? (c.enabled ? 'enable' : 'disable') : undefined,
    })
    return id
  }
  page(subject: string, actor: string, operation: string, at: number, item?: unknown, removed?: WorkPage) {
    const page = removed ?? this.#apps.page(subject)
    const topic =
      operation === '@create'
        ? 'page.created'
        : operation === '@rename'
          ? 'page.renamed'
          : removed
            ? 'page.removed'
            : 'page.changed'
    const rows = 'items' in page ? (page.items as ThingItems) : []
    const changed =
      topic === 'page.changed'
        ? item
          ? rows.find((r) => r.id === item)
          : operation === 'add'
            ? rows.at(-1)
            : undefined
        : undefined
    this.emit(
      {
        project: page.project,
        at,
        actor,
        topic,
        subject,
        app: page.app,
        action: page.action,
        revision: page.revision,
        operation: operation.startsWith('@') ? undefined : operation,
      },
      changed,
    )
  }
  emit(envelope: Envelope, row?: Row, dedup?: string, notify = true) {
    const { project, at, topic, actor, subject, ...details } = envelope
    const result = this.#db
      .prepare(
        `INSERT INTO project_events(project,at,topic,actor,subject,details,dedup) VALUES(?,?,?,?,?,?,?) ON CONFLICT(project,dedup) DO NOTHING`,
      )
      .run(project, at, topic, actor, subject, JSON.stringify(details), dedup ?? null)
    if (!result.changes || !notify || details.cause !== undefined || !Object.hasOwn(triggers, topic)) return
    const event = { ...envelope, seq: Number(result.lastInsertRowid) }
    const subscribers = this.#db
      .prepare('SELECT * FROM event_rules WHERE project=? AND enabled=1 ORDER BY rowid')
      .all(project)
    for (const sub of subscribers) {
      const rule: Rule = JSON.parse(String(sub.body))
      if (
        rule.topic !== topic ||
        (rule.app && rule.app !== event.app) ||
        (rule.action && rule.action !== event.action) ||
        (rule.page && rule.page !== subject) ||
        (rule.thread && rule.thread !== event.thread) ||
        (rule.operation && rule.operation !== event.operation) ||
        (rule.when && row?.[rule.when.field] !== rule.when.equals)
      )
        continue
      const id = String(sub.id)
      let status = 'done',
        run: string | null = null
      this.#db.exec('SAVEPOINT deliver')
      try {
        const effect = rule.effect
        if (effect.type === 'bot') {
          if (
            this.#db
              .prepare(
                "SELECT 1 FROM event_effects e JOIN runs r ON r.id=e.run WHERE e.rule=? AND r.phase IN ('approval','queued','starting','running') LIMIT 1",
              )
              .get(id)
          )
            status = 'pending'
          else {
            run = this.#bot(project, rule, event)
            status = String(this.#db.prepare('SELECT phase FROM runs WHERE id=?').get(run)!.phase)
          }
        } else {
          if (effect.page === subject || this.#checkTarget(project, rule) !== sub.target)
            throw new InputError('페이지 정의가 변경되었습니다.')
          const dest = this.#apps.page(effect.page)
          if (effect.type === 'plugin') {
            const result = this.#apps.studio.services.invoke(
              dest,
              dest.revision,
              effect.release,
              effect.method,
              { event },
              false,
            )
            if (result.revision !== dest.revision)
              this.emit({
                project,
                at,
                topic: 'page.changed',
                actor: 'rule',
                subject: dest.id,
                app: dest.app,
                action: dest.action,
                operation: 'plugin-' + effect.method,
                revision: result.revision,
                cause: event.seq,
              })
          } else {
            const input: Record<string, unknown> = { ...effect.values }
            for (const [to, from] of Object.entries(effect.copy ?? {})) input[to] = row?.[from]
            this.#apps.change({
              type: 'page.apply',
              id: dest.id,
              revision: dest.revision,
              operation: 'add',
              input: input as Record<string, string | number | boolean>,
            })
            this.emit({
              project,
              at,
              topic: 'page.changed',
              actor: 'rule',
              subject: dest.id,
              app: dest.app,
              action: dest.action,
              operation: 'add',
              revision: this.#apps.page(dest.id).revision,
              cause: event.seq,
            })
          }
        }
        this.#db.exec('RELEASE deliver')
      } catch (error) {
        this.#db.exec('ROLLBACK TO deliver; RELEASE deliver')
        if (!(error instanceof InputError)) throw error
        run = null
        status = 'blocked'
      }
      this.#db
        .prepare('INSERT INTO event_effects(event,rule,status,run) VALUES(?,?,?,?)')
        .run(event.seq, id, status, run)
      this.emit({
        project,
        at,
        topic: 'rule.' + status,
        actor: 'rule',
        subject: id,
        cause: event.seq,
        operation: run ?? undefined,
      })
    }
  }
}
