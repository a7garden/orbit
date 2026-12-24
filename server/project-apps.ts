import type { DatabaseSync } from 'node:sqlite'
import { randomUUID, createHash } from 'node:crypto'
import { Studio } from './canvas-library.ts'
import { agentView } from './app-views.ts'
import { guardRemoval, recordLinks } from './record-links.ts'
import { PluginStore, unpack, permit, type Grants } from './plugin-sdk.ts'
import { appView, builtins, serverHost, state, operationsFor } from './thing-host.ts'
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
  readonly studio: Studio
  readonly packages: PluginStore
  constructor(db: DatabaseSync) {
    this.#db = db
    this.studio = new Studio(db)
    this.packages = new PluginStore(db)
  }
  list(project: string) {
    const rows = this.#db
      .prepare('SELECT manifest FROM project_apps WHERE project=? ORDER BY id')
      .all(project)
    const apps: ProjectApp[] = [...builtins]
    const registered = new Set(apps.map((a) => a.id))
    for (const entry of this.studio.catalog()) {
      if (registered.has(entry.app)) continue
      const [app, action] = entry.provider.split('/')
      const provider = builtins.find((a) => a.id === app)?.actions.find((a) => a.id === action)
      if (!provider && entry.provider !== 'canvas') throw new InputError('앱 데이터 기능을 찾지 못했습니다.')
      const view = { ...(provider ?? { kind: 'canvas' as const }), name: entry.name, id: entry.action }
      apps.push({ id: entry.app, name: entry.name, version: 1, actions: [view] })
      registered.add(entry.app)
    }
    for (const row of rows) {
      const raw = JSON.parse(String(row.manifest))
      const app = raw.sdk === 1 ? unpack(raw) : projectApp.parse(raw)
      if (app) apps.push(app)
    }
    return apps
  }
  #reserved(id: string) {
    return (
      builtins.some((m) => m.id === id) ||
      !!this.studio.latest(id, 'main') ||
      !!this.#db
        .prepare(
          'SELECT 1 FROM project_pages p WHERE app=? AND NOT EXISTS (SELECT 1 FROM project_apps a WHERE a.project=p.project AND a.id=p.app)',
        )
        .get(id)
    )
  }
  plugin(c: Extract<Command, { type: `plugin.${string}` }>) {
    if (c.type === 'plugin.install' && this.#reserved(c.manifest.id))
      throw new InputError('내장 앱과 같은 ID입니다.')
    return this.packages.change(c)
  }
  install(project: string, manifest: ProjectApp) {
    if (manifest.actions.some((a) => a.kind === 'records' || a.kind === 'extension'))
      throw new InputError('플러그인 설치 절차를 사용하세요.')
    if (
      this.#reserved(manifest.id) ||
      this.#db.prepare('SELECT 1 FROM project_apps WHERE project=? AND id=?').get(project, manifest.id)
    )
      throw new InputError('이미 등록된 앱입니다.')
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
  trash() {
    return this.#db
      .prepare('SELECT id,project,app,action,name,revision,removed FROM page_trash ORDER BY removed DESC')
      .all() as unknown as (WorkPage & { removed: number })[]
  }
  recover(id: string, revision: string, purge: boolean) {
    const row = this.#db.prepare('SELECT * FROM page_trash WHERE id=? AND revision=?').get(id, revision)
    if (!row) throw new InputError('이미 처리된 항목입니다.')
    if (purge) this.studio.services.purge(String(row.project), id)
    if (purge) this.#db.prepare('DELETE FROM extension_values WHERE page=?').run(id)
    if (purge)
      this.#db.prepare('DELETE FROM studio_states WHERE project=? AND target=?').run(row.project!, id)
    if (purge) this.#db.prepare('DELETE FROM studio_views WHERE project=? AND target=?').run(row.project!, id)
    if (!purge) {
      const { action } = this.#resolve(String(row.project), String(row.app), String(row.action))
      const offline = action.kind === 'extension' && JSON.parse(String(row.definition)).version === 0
      const saved = JSON.parse(String(row.definition))
      // A catalog title may change while this instance is in the trash.
      const compatible =
        this.studio.latest(String(row.app), String(row.action)) &&
        JSON.stringify({ ...action, name: saved.name }) === row.definition
      if (!offline && !compatible && JSON.stringify(action) !== row.definition)
        throw new InputError('삭제할 때의 앱 버전과 구성이 필요합니다.')
      this.#db
        .prepare(
          `INSERT INTO project_pages(id,project,app,action,name,revision,items)
        SELECT id,project,app,action,name,?,items FROM page_trash WHERE id=?`,
        )
        .run(randomUUID(), id)
      if (action.kind === 'records') {
        const restored = this.#stored(id)
        recordLinks(this.#db, restored, action, restored.items, true)
      }
    }
    this.#db.prepare('DELETE FROM page_trash WHERE id=?').run(id)
    return id
  }
  pages(project?: string) {
    return this.#db
      .prepare(
        `SELECT p.id,p.project,p.name,p.app,p.action,p.revision FROM project_pages p LEFT JOIN project_apps a ON a.project=p.project AND a.id=p.app WHERE (? IS NULL OR p.project=?) AND coalesce(json_extract(a.manifest,'$.enabled'),1)=1 ORDER BY p.rowid`,
      )
      .all(project ?? null, project ?? null) as unknown as WorkPage[]
  }
  #stored(id: string) {
    const row = this.#db
      .prepare('SELECT id,project,app,action,name,revision,items FROM project_pages WHERE id=?')
      .get(id) as unknown as (WorkPage & { items: string }) | undefined
    if (!row) throw new InputError('작업 페이지를 찾을 수 없습니다.')
    const action = this.list(row.project)
      .find((app) => app.id === row.app)
      ?.actions.find((action) => action.id === row.action)
    if (
      !action &&
      row.action === 'main' &&
      !this.#db.prepare('SELECT 1 FROM project_apps WHERE project=? AND id=?').get(row.project, row.app)
    ) {
      // Keep data export and trash available when a trusted extension is not loaded.
      return {
        ...row,
        definition: {
          id: 'main',
          kind: 'extension' as const,
          extension: row.app,
          name: row.app,
          version: 0,
          html: '',
        },
        items: state(JSON.parse(row.items)),
      }
    }
    if (!action) throw new InputError('프로젝트 앱 또는 기능을 찾을 수 없습니다.')
    return { ...row, definition: action, items: state(JSON.parse(row.items)) }
  }
  page(id: string): PageContent {
    const { definition, items, ...page } = this.#stored(id)
    const view = appView({ db: this.#db, project: page.project, page, items }, definition)
    if (definition.kind === 'records' && definition.fields.some((f) => f.type === 'reference'))
      return { ...page, ...view, live: true, references: recordLinks(this.#db, page, definition, items) }
    return { ...page, ...view }
  }
  actions(id: string, agent = false, grants?: Grants) {
    const { definition, revision, app, project } = this.#stored(id)
    const live = agent ? this.packages.grants(project) : new Map()
    const ops = operationsFor(definition)
    const current = this.studio.current(project, id)
    const methods = current ? (this.studio.services.features(String(current)).methods ?? []) : []
    return {
      id,
      revision,
      kind: definition.kind,
      actions: [
        ...Object.entries(ops)
          .filter(([name, op]) => !agent || (op.access === 'edit' && permit(grants, live, app, name)))
          .map(([operation, { description, input, access }]) => ({ operation, description, input, access })),
        ...methods
          .filter((m) => !agent || (m.agent && permit(grants, live, app, 'plugin-' + m.id)))
          .map((m) => ({
            operation: 'plugin-' + m.id,
            description: m.description,
            input: {},
            access: m.agent ? 'edit' : 'host',
          })),
      ],
    }
  }
  search(project: string, search = '', offset = 0, allowed = (app: string) => !!app) {
    const q = search.trim().toLowerCase()
    if (q.length > 120 || !Number.isSafeInteger(offset) || offset < 0)
      throw new InputError('검색어나 시작 위치를 확인하세요.')
    const matches = (...values: string[]) => values.some((v) => v.toLowerCase().includes(q))
    const apps = this.list(project)
      .filter((a) => allowed(a.id))
      .filter((a) => matches(a.id, a.name) || a.actions.some((c) => matches(c.id, c.kind, c.name)))
      .map(({ id, name, actions }) => ({
        id,
        name,
        actions: actions.map(({ id, kind, name }) => ({ id, kind, name })),
      }))
    const pages = this.pages(project).filter((p) => allowed(p.app) && matches(p.id, p.name, p.app, p.action))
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
      this.studio.attach(c.project, id, c.app, c.action)
      return id
    }
    const page = this.#stored(c.id)
    if (page.revision !== c.revision) throw new InputError('페이지가 변경됐습니다. 최신 내용을 확인하세요.')
    if (c.type === 'page.remove') {
      if (page.definition.kind === 'records')
        guardRemoval(
          this.#db,
          page,
          this.#resolve(page.project, page.app, page.action).app.actions.filter((a) => a.kind === 'records'),
        )
      this.#db
        .prepare(
          `INSERT INTO page_trash(id,project,app,action,name,revision,items,definition,removed)
        SELECT id,project,app,action,name,?,items,?,? FROM project_pages WHERE id=?`,
        )
        .run(randomUUID(), JSON.stringify(page.definition), Date.now(), c.id)
      this.#db.prepare('DELETE FROM project_pages WHERE id=?').run(c.id)
      return c.id
    }
    if (c.type === 'page.rename') page.name = c.name
    else if (c.type === 'page.apply') {
      const bound = this.studio.current(page.project, page.id)
      if (
        bound &&
        c.operation.startsWith('plugin-') &&
        this.studio.services.features(String(bound)).methods?.some((m) => 'plugin-' + m.id === c.operation)
      ) {
        this.studio.services.invoke(
          this.page(page.id),
          c.revision,
          String(bound),
          c.operation.slice(7),
          c.input,
          agent,
        )
        return c.id
      }
      const ops = operationsFor(page.definition)
      if (!ops || !Object.hasOwn(ops, c.operation)) throw new InputError('지원하지 않는 작업입니다.')
      const op = ops[c.operation]
      if (agent && op.access !== 'edit') throw new InputError('에이전트에 허용되지 않은 작업입니다.')
      page.items = op.apply(page.items, c.input, page.definition, { db: this.#db, page: page.id })
      if (page.definition.kind === 'records') recordLinks(this.#db, page, page.definition, page.items, true)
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
  tool(
    project: string,
    run: string,
    call: PageCall,
    grants?: Grants,
    changed?: (id: string, operation: string, item?: unknown) => void,
  ): string {
    const live = this.packages.grants(project)
    const allowed = (app: string) => permit(grants, live, app)
    const check = (app: string, operation?: string) => {
      if (!permit(grants, live, app, operation))
        throw new InputError('이번 실행에서는 이 플러그인에 접근할 수 없습니다.')
      return app
    }
    const scoped = (id: string, operation?: string) => {
      const row = this.#db.prepare('SELECT app FROM project_pages WHERE id=? AND project=?').get(id, project)
      if (!row) throw new InputError('이 프로젝트에 해당 페이지가 없습니다.')
      check(String(row.app), operation)
      return id
    }
    if (call.tool === 'orbit_pages') {
      const parsed = query.safeParse(call.args)
      if (!parsed.success) throw new InputError('페이지 id 또는 app과 action을 함께 지정하세요.')
      if ('source' in parsed.data) {
        if (parsed.data.source !== 'home') scoped(parsed.data.source)
        const row = this.#db
          .prepare('SELECT release FROM studio_views WHERE project=? AND target=?')
          .get(project, parsed.data.source)
        if (!row) throw new InputError('연결된 앱이 없습니다.')
        return JSON.stringify({
          ...this.studio.release(String(row.release)),
          runtimeErrors: this.studio.live.errors(project, parsed.data.source, String(row.release)),
        })
      }
      if ('actions' in parsed.data) return JSON.stringify(this.actions(scoped(parsed.data.id), true, grants))
      const { offset = 0 } = parsed.data
      if ('search' in parsed.data)
        return JSON.stringify(this.search(project, parsed.data.search, offset, allowed))
      if ('app' in parsed.data)
        return agentView(this.inspect(project, check(parsed.data.app), parsed.data.action), offset)
      const { id } = parsed.data
      if (!id) return JSON.stringify(this.search(project, '', offset, allowed))
      return agentView(this.page(scoped(id)), offset)
    }
    if (call.tool !== 'orbit_update') throw new InputError('지원하지 않는 작업 페이지 도구입니다.')
    const parsed = mutation.safeParse(call.args)
    if (!parsed.success) throw new InputError('작업에 맞는 필드, UUID, 열 번호와 이름을 확인하세요.')
    const args = parsed.data
    if (args.op === 'create' || args.op === 'board') check(args.app, '@metadata')
    else if (args.op !== 'design') scoped(args.id, args.op === 'apply' ? args.operation : '@metadata')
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
    const current =
      args.op === 'apply' && args.operation.startsWith('plugin-')
        ? this.studio.current(project, args.id)
        : null
    if (
      args.op === 'apply' &&
      current &&
      this.studio.services.features(String(current)).methods?.some((m) => 'plugin-' + m.id === args.operation)
    ) {
      const page = this.page(args.id)
      const response = this.studio.services.invoke(
        page,
        args.revision,
        String(current),
        args.operation.slice(7),
        args.input,
        true,
      )
      const result = JSON.stringify(response)
      if (response.revision !== page.revision) changed?.(args.id, args.operation)
      this.#db
        .prepare('INSERT INTO page_tool_receipts(run,task,fingerprint,result) VALUES(?,?,?,?)')
        .run(run, call.task, fingerprint, result)
      return result
    }
    if (args.op === 'design') {
      const draft = this.studio.propose(project, args)
      const result = JSON.stringify({ draft, status: 'pending', review: '앱 추가 → 초안 검토' })
      this.#db
        .prepare('INSERT INTO page_tool_receipts(run,task,fingerprint,result) VALUES(?,?,?,?)')
        .run(run, call.task, fingerprint, result)
      return result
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
    const operation =
      args.op === 'board' || args.op === 'create'
        ? '@create'
        : args.op === 'rename'
          ? '@rename'
          : args.op === 'apply'
            ? args.operation
            : args.item
              ? 'update'
              : 'add'
    const input = args.op === 'apply' ? (args.input as { id?: unknown; item?: unknown }) : undefined
    changed?.(id, operation, item ?? input?.id ?? input?.item)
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
