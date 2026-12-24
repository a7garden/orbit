import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { z } from 'zod'
import { Workspace } from '../workspace.ts'
import { command } from '../shared/model.ts'
import { capabilities, type Capabilities } from '../plugins/studio/contract.ts'
import { InputError } from './input-error.ts'

export const trialSpec = z.strictObject({
  ...capabilities.shape,
  provider: z.string().max(80).optional(),
  initial: z.record(z.string(), z.json()).optional(),
  settings: z.record(z.string(), z.json()).optional(),
})
export const trialMessage = z.strictObject({
  operation: z.string().max(64),
  input: z.json().optional(),
  request: z.union([z.boolean(), z.literal('rows'), z.literal('agent')]).optional(),
})
type Spec = Capabilities & {
  provider?: string
  initial?: Record<string, z.util.JSONType>
  settings?: Record<string, z.util.JSONType>
}

// A fresh in-memory host. Only a fixed page and a small allow-list of its
// operations are reachable. No path, command, release or project comes from HTML.
export class AppTrial {
  #db = new Workspace(':memory:')
  #release: string
  #id: string
  #settings: Spec['settings']
  writes = 0
  constructor(spec: Spec) {
    const db = this.#db,
      project = '검증',
      name = '미리보기'
    try {
      db.addProject(project, tmpdir())
      const parent = db.library(project).releases.find((a) => a.provider === spec.provider)?.id
      this.#release = db.execute({
        type: 'studio.publish',
        project,
        name,
        html: '<main></main>',
        methods: spec.methods,
        parent,
      })
      this.#settings = spec.settings ?? {}
      this.#id = db.trialInstall(project, this.#release, this.#settings, spec.initial ?? {})
      this.writes = 0
    } catch (e) {
      db.close()
      throw e
    }
  }
  close() {
    this.#db.close()
  }
  context() {
    const page = this.#db.page(this.#id)
    const local = this.#db.library(page.project, page.id).local
    const canvas = page.definition.kind === 'canvas'
    return {
      project: page.project,
      view: canvas ? 'canvas' : 'page',
      preview: false,
      items: page.items,
      settings: this.#settings,
      pages: [],
      state: canvas ? page.items[0] : local.value,
      revision: page.revision,
      stateRevision: local.revision,
      columns: page.definition.kind === 'board' ? page.definition.columns : undefined,
    }
  }
  perform(message: unknown) {
    const { operation, input, request } = trialMessage.parse(message)
    const db = this.#db,
      id = this.#id,
      release = this.#release
    const page = db.page(id),
      revision = page.revision,
      project = page.project
    const before = this.context()
    let action: unknown
    if (request === 'agent') throw new InputError('테스트에서는 실제 에이전트를 호출하지 않습니다.')
    if (request === 'rows')
      action = { type: 'studio.rows', table: operation, id, revision, release, query: input }
    else if (request)
      action = { type: 'studio.invoke', id, revision, release, method: operation, input: input ?? null }
    else if (operation === 'save' && page.definition.kind !== 'canvas')
      action = {
        type: 'studio.save',
        page: id,
        project,
        release,
        revision: before.stateRevision,
        value: input,
      }
    else if (
      (operation === 'save' && page.definition.kind === 'canvas') ||
      (page.definition.kind === 'board' && ['add', 'update'].includes(operation))
    )
      action = { type: 'page.apply', id, revision, operation, input }
    else if (operation === 'drop' && page.definition.kind === 'board')
      action = { type: 'page.drop', id, revision, item: (input as { item?: unknown })?.item }
    else throw new InputError('지원하지 않는 앱 작업: ' + operation)
    const parsed = command.safeParse(action)
    if (!parsed.success) throw new InputError('입력 형식 오류: ' + operation)
    const result = db.execute(parsed.data)
    const after = this.context()
    const changed = after.revision !== before.revision || after.stateRevision !== before.stateRevision
    if (changed) this.writes++
    return { value: request ? JSON.parse(result).value : true, context: changed ? after : undefined }
  }
}

// Manual preview sessions are ephemeral, bounded and unrelated to user data.
export function trials() {
  const active = new Map<string, { db: AppTrial; timer: ReturnType<typeof setTimeout> }>()
  function dispose(key: string) {
    const s = active.get(key)
    if (s) {
      clearTimeout(s.timer)
      s.db.close()
      active.delete(key)
    }
  }
  return (body: unknown): { key?: string; context?: ReturnType<AppTrial['context']>; value?: unknown } => {
    const { key, spec, message, close } = z
      .strictObject({
        key: z.uuid().optional(),
        spec: trialSpec.optional(),
        message: trialMessage.optional(),
        close: z.boolean().optional(),
      })
      .parse(body)
    if (key && close) {
      dispose(key)
      return {}
    }
    if (key) {
      const s = active.get(key)
      if (!s) throw new InputError('미리보기가 만료됐습니다. 다시 열어주세요.')
      s.timer.refresh()
      return s.db.perform(message)
    }
    if (!spec || active.size >= 16) throw new InputError('미리보기를 닫고 다시 시도하세요.')
    const token = randomUUID()
    const db = new AppTrial(spec)
    active.set(token, { db, timer: setTimeout(() => dispose(token), 300000).unref() })
    return { key: token, context: db.context() }
  }
}
