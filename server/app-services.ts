import { isDeepStrictEqual } from 'node:util'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import type { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import {
  capabilities,
  cdn,
  installation,
  type Capabilities,
  type Installation,
} from '../plugins/studio/contract.ts'
import type { PageContent } from '../shared/model.ts'
import { InputError } from './input-error.ts'

const worker = fileURLToPath(new URL('./plugin-vm.ts', import.meta.url))
const output = z.strictObject({ value: z.json(), store: z.record(z.string(), z.json()) })
export function runMethod(body: string, data: unknown) {
  const input = JSON.stringify({ body, data })
  if (Buffer.byteLength(input) > 1024 * 1024) throw new InputError('서버 작업 입력이 너무 큽니다.')
  const result = spawnSync(process.execPath, [worker], {
    input,
    encoding: 'utf8',
    env: {},
    maxBuffer: 262144,
    timeout: 1500,
    killSignal: 'SIGKILL',
    windowsHide: true,
  })
  if (result.error && (result.error as NodeJS.ErrnoException).code === 'ETIMEDOUT')
    throw new InputError('서버 작업이 프로세스 제한 시간(1.5초)을 초과했습니다.')
  try {
    if (result.status !== 0 || result.error) throw Error()
    const parsed = output.parse(JSON.parse(result.stdout))
    if (
      Buffer.byteLength(JSON.stringify(parsed.store)) > 131072 ||
      Buffer.byteLength(JSON.stringify(parsed.value)) > 65536
    )
      throw Error()
    return parsed
  } catch {
    throw new InputError('서버 작업이 실패했습니다. 코드와 시간·크기 제한을 확인하세요.')
  }
}

export class AppServices {
  #db: DatabaseSync
  constructor(db: DatabaseSync) {
    this.#db = db
  }
  features(id: string): Capabilities {
    const row = this.#db.prepare('SELECT spec FROM studio_features WHERE id=?').get(id)
    return row ? capabilities.parse(JSON.parse(String(row.spec))) : {}
  }
  save(id: string, d: Capabilities) {
    const origins = d.dependencies?.length ? [...new Set([...(d.origins ?? []), cdn])] : d.origins
    const spec = capabilities.parse({
      origins,
      methods: d.methods,
      dependencies: d.dependencies,
      scenarios: d.scenarios,
    })
    if (spec.origins?.length || spec.methods?.length || spec.scenarios?.length)
      this.#db.prepare('INSERT INTO studio_features VALUES(?,?)').run(id, JSON.stringify(spec))
  }
  active(project: string, target: string) {
    return this.#db
      .prepare(
        'SELECT release,app FROM studio_views JOIN studio_catalog USING(release) WHERE project=? AND target=?',
      )
      .get(project, target)
  }
  network(project: string, target: string, release: string) {
    if (this.active(project, target)?.release !== release) return []
    const allowed = this.features(release).origins ?? []
    return this.#db
      .prepare('SELECT origin FROM studio_network WHERE project=? AND target=? AND release=? ORDER BY origin')
      .all(project, target, release)
      .map((r) => String(r.origin))
      .filter((v) => allowed.includes(v))
  }
  grant(project: string, target: string, release: string, origin: string, allow: boolean) {
    if (
      this.active(project, target)?.release !== release ||
      !this.features(release).origins?.includes(origin)
    )
      throw new InputError('이 버전에서 요청하지 않은 연결입니다.')
    this.#db
      .prepare(
        allow
          ? 'INSERT OR IGNORE INTO studio_network VALUES(?,?,?,?)'
          : 'DELETE FROM studio_network WHERE project=? AND target=? AND release=? AND origin=?',
      )
      .run(project, target, release, origin)
  }
  used() {
    const used: Record<string, string[]> = {}
    const installations: Record<string, string[]> = {}
    for (const row of this.#db
      .prepare(
        `SELECT DISTINCT c.app,c.action,v.project,v.release FROM studio_views v JOIN studio_catalog c USING(release)
    LEFT JOIN project_pages p ON p.id=v.target AND p.project=v.project WHERE v.target='home' OR p.id IS NOT NULL ORDER BY v.project`,
      )
      .all()) {
      const key = row.app + '/' + String(row.action)
      const projects = (used[key] ??= [])
      const project = String(row.project)
      if (!projects.includes(project)) projects.push(project)
      const list = (installations[String(row.release)] ??= [])
      list.push(project)
    }
    return { used, installations }
  }
  setup(project: string, target: string): Installation | undefined {
    const row = this.#db
      .prepare(
        `SELECT plan.spec, plan.release=active.release AS exact FROM studio_plans plan
         JOIN studio_views active ON active.project=plan.project AND active.target=plan.page
         JOIN studio_catalog original ON original.release=plan.release
         JOIN studio_catalog current ON current.release=active.release
         WHERE plan.project=? AND plan.page=? AND original.app=current.app AND original.action=current.action`,
      )
      .get(project, target)
    if (row) {
      const spec = installation.parse(JSON.parse(String(row.spec)))
      // Configuration survives a compatible upgrade; never mask its new code with old HTML.
      if (!row.exact) delete spec.html
      return spec
    }
  }
  plans(project: string) {
    return this.#db
      .prepare(
        'SELECT p.id,p.release,p.spec,v.name FROM studio_plans p JOIN studio_versions v ON v.id=p.release WHERE p.project=? AND p.page IS NULL ORDER BY p.rowid DESC',
      )
      .all(project)
      .map((r) => ({
        id: String(r.id),
        release: String(r.release),
        name: String(r.name),
        ...installation.parse(JSON.parse(String(r.spec))),
      }))
  }
  plan(id: string, project: string, release: string, raw: unknown) {
    const spec = installation.parse(raw)
    if (this.plans(project).length >= 20) throw new InputError('기존 설치안을 먼저 정리하세요.')
    this.#db
      .prepare('INSERT INTO studio_plans(id,project,release,spec) VALUES(?,?,?,?)')
      .run(id, project, release, JSON.stringify(spec))
  }
  install(project: string, id: string, create: (name: string, release: string) => string) {
    const plan = this.plans(project).find((p) => p.id === id)
    if (!plan) throw new InputError('이미 처리했거나 다른 프로젝트의 설치안입니다.')
    const page = create(plan.name, plan.release)
    this.#db.prepare('UPDATE studio_plans SET page=? WHERE id=?').run(page, id)
    const row = this.#db.prepare('SELECT provider FROM studio_catalog WHERE release=?').get(plan.release)
    if (row?.provider === 'canvas')
      this.#db
        .prepare('UPDATE project_pages SET items=? WHERE id=?')
        .run(JSON.stringify([plan.initial]), page)
    else
      this.#db
        .prepare('INSERT INTO studio_states VALUES(?,?,?,?)')
        .run(project, page, randomUUID(), JSON.stringify(plan.initial))
    return page
  }
  discard(project: string, id: string) {
    if (
      !this.#db.prepare('DELETE FROM studio_plans WHERE id=? AND project=? AND page IS NULL').run(id, project)
        .changes
    )
      throw new InputError('설치안을 찾지 못했습니다.')
    return id
  }
  purge(project: string, id: string) {
    this.#db.prepare('DELETE FROM studio_private WHERE page=?').run(id)
    this.#db.prepare('DELETE FROM studio_rows WHERE page=?').run(id)
    this.#db.prepare('DELETE FROM studio_network WHERE project=? AND target=?').run(project, id)
    this.#db.prepare('DELETE FROM studio_plans WHERE project=? AND page=?').run(project, id)
  }
  invoke(page: PageContent, revision: string, release: string, key: string, input: unknown, agent: boolean) {
    const active = this.active(page.project, page.id)
    if (active?.release !== release || page.revision !== revision)
      throw new InputError('앱 또는 페이지가 변경됐습니다.')
    const method = this.features(release).methods?.find((m) => m.id === key)
    if (!method || (agent && !method.agent)) throw new InputError('이 작업은 허용되지 않습니다.')
    const prev = this.#db
      .prepare('SELECT value FROM studio_private WHERE page=? AND app=?')
      .get(page.id, active.app!)
    const state =
      page.definition.kind === 'canvas'
        ? page.items[0]
        : JSON.parse(
            String(
              this.#db
                .prepare('SELECT value FROM studio_states WHERE project=? AND target=?')
                .get(page.project, page.id)?.value ?? '{}',
            ),
          )
    const before = JSON.parse(String(prev?.value ?? '{}'))
    const { value, store } = runMethod(method.body, {
      input,
      items: page.items,
      state,
      settings: this.setup(page.project, page.id)?.settings ?? {},
      store: before,
    })
    // The VM receives a serialized copy. Reads and idempotent writes must not
    // invalidate clients, create empty stores, or trigger change automations.
    if (isDeepStrictEqual(before, store)) return { id: page.id, revision, value }
    this.#db
      .prepare('INSERT OR REPLACE INTO studio_private VALUES(?,?,?)')
      .run(page.id, active.app!, JSON.stringify(store))
    const next = randomUUID()
    this.#db.prepare('UPDATE project_pages SET revision=? WHERE id=?').run(next, page.id)
    return { id: page.id, revision: next, value }
  }
}
