import type { DatabaseSync } from 'node:sqlite'
import { randomUUID, createHash } from 'node:crypto'
import { agentView } from './app-views.ts'
import { appView, builtins, serverHost, state } from './thing-host.ts'
import { query, mutation, type PageCall } from './page-bridge.ts'
import {
  projectApp,
  type WorkPage,
  type PageContent,
  type Command,
  type ProjectApp,
} from '../shared/model.ts'
import { InputError } from './input-error.ts'

export class ProjectApps {
  #db: DatabaseSync
  constructor(db: DatabaseSync) {
    this.#db = db
  }
  list(project: string) {
    const rows = this.#db
      .prepare('SELECT manifest FROM project_apps WHERE project=? ORDER BY id')
      .all(project)
    return [...builtins, ...rows.map((r) => projectApp.parse(JSON.parse(String(r.manifest))))]
  }
  install(project: string, manifest: ProjectApp) {
    if (this.list(project).some((m) => m.id === manifest.id)) throw new InputError('이미 등록된 앱입니다.')
    this.#db
      .prepare('INSERT INTO project_apps(project,id,manifest) VALUES(?,?,?)')
      .run(project, manifest.id, JSON.stringify(manifest))
    return manifest.id
  }
  remove(project: string, app: string) {
    if (this.#db.prepare('SELECT 1 FROM project_pages WHERE project=? AND app=?').get(project, app))
      throw new InputError('이 앱을 사용하는 작업 페이지가 있습니다.')
    if (!this.#db.prepare('DELETE FROM project_apps WHERE project=? AND id=?').run(project, app).changes)
      throw new InputError('삭제할 수 있는 앱이 아닙니다.')
    return app
  }
  #resolve(project: string, id: string, key: string) {
    const app = this.list(project).find((m) => m.id === id)
    const action = app?.actions.find((a) => a.id === key)
    if (!app || !action) throw new InputError('프로젝트 앱 또는 기능을 찾을 수 없습니다.')
    return { app, action }
  }
  inspect(project: string, id: string, key: string) {
    const { action } = this.#resolve(project, id, key)
    return { project, app: id, action: key, ...appView({ db: this.#db, project, items: [] }, action) }
  }
  view(project: string, id: string, key: string) {
    const view = this.inspect(project, id, key)
    // Preserve the legacy list-only API. Inspection is always side-effect free.
    const error = serverHost.get('kind', view.definition.kind).listError
    if (error) throw new InputError(error)
    return view.items
  }
  pages(project?: string) {
    return this.#db
      .prepare(
        'SELECT id,project,name,app,action,revision FROM project_pages WHERE ? IS NULL OR project=? ORDER BY rowid',
      )
      .all(project ?? null, project ?? null) as unknown as WorkPage[]
  }
  #stored(id: string) {
    const row = this.#db
      .prepare('SELECT id,project,app,action,name,revision,items FROM project_pages WHERE id=?')
      .get(id) as unknown as (WorkPage & { items: string }) | undefined
    if (!row) throw new InputError('작업 페이지를 찾을 수 없습니다.')
    const { action } = this.#resolve(row.project, row.app, row.action)
    return { ...row, definition: action, items: state(JSON.parse(row.items)) }
  }
  page(id: string): PageContent {
    const { definition, items, ...page } = this.#stored(id)
    return { ...page, ...appView({ db: this.#db, project: page.project, page, items }, definition) }
  }
  actions(id: string, agent = false) {
    const { definition, revision } = this.#stored(id)
    const ops = serverHost.get('kind', definition.kind).operations ?? {}
    return {
      id,
      revision,
      kind: definition.kind,
      actions: Object.entries(ops)
        .filter(([, op]) => !agent || op.access === 'edit')
        .map(([operation, { description, input, access }]) => ({ operation, description, input, access })),
    }
  }
  search(project: string, search = '', offset = 0) {
    const q = search.trim().toLowerCase()
    if (q.length > 120 || !Number.isSafeInteger(offset) || offset < 0)
      throw new InputError('검색어나 시작 위치를 확인하세요.')
    const matches = (...values: string[]) => values.some((v) => v.toLowerCase().includes(q))
    const apps = this.list(project)
      .filter((a) => matches(a.id, a.name) || a.actions.some((c) => matches(c.id, c.kind, c.name)))
      .map(({ id, name, actions }) => ({
        id,
        name,
        actions: actions.map(({ id, kind, name }) => ({ id, kind, name })),
      }))
    const pages = this.pages(project).filter((p) => matches(p.id, p.name, p.app, p.action))
    return {
      apps: apps.slice(offset, offset + 30),
      pages: pages.slice(offset, offset + 30),
      next: Math.max(apps.length, pages.length) > offset + 30 ? offset + 30 : null,
    }
  }
  change(c: Extract<Command, { type: `page.${string}` }>, agent = false) {
    if (c.type === 'page.create') {
      const { action } = this.#resolve(c.project, c.app, c.action)
      const items = serverHost.get('kind', action.kind).initial?.(action) ?? []
      const id = randomUUID()
      this.#db
        .prepare('INSERT INTO project_pages(id,project,app,action,name,revision,items) VALUES(?,?,?,?,?,?,?)')
        .run(id, c.project, c.app, c.action, c.name, randomUUID(), JSON.stringify(state(items)))
      return id
    }
    const page = this.#stored(c.id)
    if (page.revision !== c.revision) throw new InputError('페이지가 변경됐습니다. 최신 내용을 확인하세요.')
    if (c.type === 'page.remove') {
      this.#db.prepare('DELETE FROM project_pages WHERE id=?').run(c.id)
      return c.id
    }
    if (c.type === 'page.rename') page.name = c.name
    else if (c.type === 'page.apply') {
      const ops = serverHost.get('kind', page.definition.kind).operations
      if (!ops || !Object.hasOwn(ops, c.operation)) throw new InputError('지원하지 않는 작업입니다.')
      const op = ops[c.operation]
      if (agent && op.access !== 'edit') throw new InputError('에이전트에 허용되지 않은 작업입니다.')
      page.items = op.apply(page.items, c.input, page.definition)
    } else {
      const change = serverHost.get('kind', page.definition.kind).change
      if (!change) throw new InputError('항목을 수정할 수 없는 페이지입니다.')
      change(page.items, page.definition, c)
    }
    this.#db
      .prepare('UPDATE project_pages SET name=?,items=?,revision=? WHERE id=?')
      .run(page.name, JSON.stringify(state(page.items)), randomUUID(), page.id)
    return page.id
  }
  // Called inside the host transaction, after checking the live turn's project and grant.
  tool(project: string, run: string, call: PageCall): string {
    const scoped = (id: string) => {
      if (!this.#db.prepare('SELECT 1 FROM project_pages WHERE id=? AND project=?').get(id, project))
        throw new InputError('이 프로젝트에 해당 페이지가 없습니다.')
      return id
    }
    if (call.tool === 'orbit_pages') {
      const parsed = query.safeParse(call.args)
      if (!parsed.success) throw new InputError('페이지 id 또는 app과 action을 함께 지정하세요.')
      if ('actions' in parsed.data) return JSON.stringify(this.actions(scoped(parsed.data.id), true))
      const { offset = 0 } = parsed.data
      if ('search' in parsed.data) return JSON.stringify(this.search(project, parsed.data.search, offset))
      if ('app' in parsed.data)
        return agentView(this.inspect(project, parsed.data.app, parsed.data.action), offset)
      const { id } = parsed.data
      if (!id) return JSON.stringify(this.search(project, '', offset))
      return agentView(this.page(scoped(id)), offset)
    }
    if (call.tool !== 'orbit_update') throw new InputError('지원하지 않는 작업 페이지 도구입니다.')
    const parsed = mutation.safeParse(call.args)
    if (!parsed.success) throw new InputError('작업에 맞는 필드, UUID, 열 번호와 이름을 확인하세요.')
    const args = parsed.data
    const fingerprint = createHash('sha256')
      .update(JSON.stringify([project, args]))
      .digest('hex')
    const prior = this.#db
      .prepare('SELECT fingerprint,result FROM page_tool_receipts WHERE run=? AND task=?')
      .get(run, call.task)
    if (prior) {
      if (prior.fingerprint !== fingerprint)
        throw new InputError('이미 다른 내용으로 처리한 도구 호출입니다.')
      return String(prior.result)
    }
    let id: string, item: string | undefined
    if (args.op === 'board' || args.op === 'create') {
      if (args.op === 'board') {
        const manifest = projectApp.safeParse({
          version: 1,
          id: args.app,
          name: args.name,
          actions: [{ id: 'tasks', name: args.name, kind: 'board', columns: args.columns }],
        })
        if (!manifest.success)
          throw new InputError('보드 이름과 열 이름을 확인하세요. 열 이름은 서로 달라야 합니다.')
        this.install(project, manifest.data)
      }
      id = this.change({
        type: 'page.create',
        project,
        app: args.app,
        action: args.op === 'board' ? 'tasks' : args.action,
        name: args.name,
      })
    } else {
      const page = this.#stored(scoped(args.id))
      if (args.op === 'apply') {
        id = this.change(
          {
            type: 'page.apply',
            id: page.id,
            revision: args.revision,
            operation: args.operation,
            input: args.input,
          },
          true,
        )
      } else if (args.op === 'rename') {
        id = this.change({ type: 'page.rename', id: page.id, revision: args.revision, name: args.name })
      } else {
        if (args.item && !page.items.some((i) => i.id === args.item))
          throw new InputError('보드 항목을 찾을 수 없습니다.')
        item = args.item ?? randomUUID()
        id = this.change({
          type: 'page.item',
          id: page.id,
          revision: args.revision,
          item,
          title: args.title,
          column: args.column,
        })
      }
    }
    const result = JSON.stringify({ id, revision: this.#stored(id).revision, item })
    this.#db
      .prepare('INSERT INTO page_tool_receipts(run,task,fingerprint,result) VALUES(?,?,?,?)')
      .run(run, call.task, fingerprint, result)
    return result
  }
  prompt(c: Extract<Command, { type: 'app.run' }>) {
    const { app, action } = this.#resolve(c.project, c.app, c.action)
    const prompt = serverHost.get('kind', action.kind).prompt
    if (!prompt) throw new InputError('조회 전용 기능입니다.')
    return prompt(app.name, action, c.input)
  }
}
