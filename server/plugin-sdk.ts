import { createHash, randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { migrate } from './migration.ts'
import { valuesFor } from '../plugins/records/values.ts'
import { definitions, definition, pluginPackage, type PluginPackage } from '../plugins/records/contract.ts'
import { recordOperations } from '../plugins/records/server.ts'
import { InputError } from './input-error.ts'
import type { Command, ProjectApp } from '../shared/model.ts'

export const digest = (pkg: PluginPackage) =>
  createHash('sha256')
    .update(JSON.stringify(pluginPackage.parse(pkg)))
    .digest('hex')
const policy = z.strictObject({
  access: z.enum(['inherit', 'off', 'read', 'edit']),
  operations: z.array(z.string()).optional(),
})
const stored = z.strictObject({
  sdk: z.literal(1),
  enabled: z.boolean(),
  release: pluginPackage,
  policy: policy.optional(),
  revision: z.string().optional(),
})
type Grant = { revision: string; read: boolean; edit: boolean; metadata: boolean; operations?: string[] }
export type Grants = ReadonlyMap<string, Grant>
export function permit(before: Grants | undefined, live: Grants, app: string, operation?: string) {
  const actual = live.get(app),
    start = before?.get(app)
  if (!actual) return !start
  if (!actual.read || !start?.read) return false
  if (!operation) return true
  if (actual.revision !== start.revision) return false
  if (operation === '@metadata') return actual.metadata && start.metadata
  if (!actual.edit || !start.edit) return false
  return !actual.operations || actual.operations.includes(operation)
}
export function asApp(release: PluginPackage): ProjectApp {
  return { version: 1, id: release.id, name: release.name, actions: definitions(release) }
}
export function unpack(raw: unknown) {
  const { release, enabled } = stored.parse(raw)
  return enabled ? asApp(release) : undefined
}
export function preview(pkg: PluginPackage, sample?: unknown) {
  const def = definition(pkg)
  const operations = recordOperations(def)
  return {
    manifest: pkg,
    digest: digest(pkg),
    actions: Object.entries(operations).map(([operation, { input, access, description }]) => ({
      operation,
      description,
      input,
      access,
    })),
    pages: definitions(pkg).map((d) => ({
      id: d.id,
      name: d.name,
      actions: Object.keys(recordOperations(d)),
    })),
    items: sample === undefined ? [] : valuesFor(def, operations.add.apply([], sample, def)),
  }
}

type Change = Extract<Command, { type: `plugin.${string}` }>
// Called inside Workspace's command transaction. The head and immutable releases share the app namespace.
export class PluginStore {
  #db: DatabaseSync
  constructor(db: DatabaseSync) {
    this.#db = db
  }
  grants(project: string) {
    const rows = this.#db
      .prepare("SELECT manifest FROM project_apps WHERE project=? AND json_extract(manifest,'$.enabled')=1")
      .all(project)
    const grants = new Map<string, Grant>()
    for (const row of rows) {
      const { release, policy, revision } = stored.parse(JSON.parse(String(row.manifest)))
      grants.set(release.id, {
        revision: revision ?? digest(release),
        read: policy?.access !== 'off',
        metadata: policy?.access !== 'read' && !policy?.operations,
        edit: release.agentEdit && policy?.access !== 'read' && policy?.access !== 'off',
        operations: policy?.operations,
      })
    }
    return grants
  }
  release(project: string, id: string, version: number) {
    if (!Number.isSafeInteger(version) || version < 1) throw new InputError('버전 번호를 확인하세요.')
    const saved = this.#db
      .prepare('SELECT manifest FROM plugin_releases WHERE project=? AND app=? AND version=?')
      .get(project, id, version)
    if (!saved) throw new InputError('저장된 버전이 없습니다.')
    return pluginPackage.parse(JSON.parse(String(saved.manifest)))
  }
  list(project: string) {
    const rows = this.#db
      .prepare(
        "SELECT manifest FROM project_apps WHERE project=? AND json_extract(manifest,'$.sdk')=1 ORDER BY id",
      )
      .all(project)
    return rows.map((row) => {
      const { release, enabled, policy, revision } = stored.parse(JSON.parse(String(row.manifest)))
      const versions = this.#db
        .prepare('SELECT version,digest FROM plugin_releases WHERE project=? AND app=? ORDER BY version DESC')
        .all(project, release.id)
      return {
        id: release.id,
        name: release.name,
        enabled,
        version: release.version,
        digest: digest(release),
        agentEdit: release.agentEdit,
        revision: revision ?? digest(release),
        policy: policy ?? { access: 'inherit' as const },
        operations: [...new Set(definitions(release).flatMap((d) => Object.keys(recordOperations(d))))],
        versions,
      }
    })
  }
  change(c: Change) {
    const { project } = c
    const id = c.type === 'plugin.install' ? c.manifest.id : c.id
    const row = this.#db
      .prepare('SELECT manifest FROM project_apps WHERE project=? AND id=?')
      .get(project, id)
    const old = row ? stored.safeParse(JSON.parse(String(row.manifest))).data : undefined
    if (row && !old) throw new InputError('같은 ID의 앱이 있습니다.')
    const current = old?.release
    if ((current?.version ?? 0) !== c.current) throw new InputError('설치 버전을 다시 확인하세요.')
    if (c.type === 'plugin.access') {
      if (!old || !current || c.revision !== (old.revision ?? digest(current)))
        throw new InputError('권한 설정을 다시 확인하세요.')
      const names = new Set(definitions(current).flatMap((d) => Object.keys(recordOperations(d))))
      if (c.operations?.some((name) => !names.has(name)) || (c.operations && c.access !== 'edit'))
        throw new InputError('허용할 작업 이름과 편집 권한을 확인하세요.')
      this.#db
        .prepare('UPDATE project_apps SET manifest=? WHERE project=? AND id=?')
        .run(
          JSON.stringify({
            ...old,
            revision: randomUUID(),
            policy: { access: c.access, operations: c.operations },
          }),
          project,
          id,
        )
      return id
    }
    let release: PluginPackage
    if (c.type === 'plugin.install') {
      release = pluginPackage.parse(c.manifest)
      const latest = this.#db
        .prepare('SELECT max(version) AS v FROM plugin_releases WHERE project=? AND app=?')
        .get(project, id)
      if (release.version <= Number(latest?.v ?? 0))
        throw new InputError('이전 배포보다 높은 버전이 필요합니다.')
    } else {
      if (!current) throw new InputError('설치된 플러그인이 없습니다.')
      if (c.type === 'plugin.restore') {
        release = this.release(project, id, c.version)
      } else release = current
    }
    if (c.type !== 'plugin.disable' && digest(release) !== c.approve)
      throw new InputError('검토한 패키지와 다릅니다. 다시 미리 보세요.')
    if (current) migrate(this.#db, project, current, release)
    const head = JSON.stringify({
      sdk: 1,
      enabled: c.type !== 'plugin.disable',
      release,
      policy: old?.policy,
      revision: randomUUID(),
    })
    this.#db
      .prepare(
        'INSERT INTO project_apps(project,id,manifest) VALUES(?,?,?) ON CONFLICT(project,id) DO UPDATE SET manifest=excluded.manifest',
      )
      .run(project, id, head)
    if (c.type === 'plugin.install')
      this.#db
        .prepare('INSERT INTO plugin_releases(project,app,version,digest,manifest) VALUES(?,?,?,?,?)')
        .run(project, id, release.version, digest(release), JSON.stringify(release))
    const update = this.#db.prepare('UPDATE project_pages SET revision=? WHERE id=?')
    for (const page of this.#db
      .prepare('SELECT id FROM project_pages WHERE project=? AND app=?')
      .all(project, id))
      update.run(randomUUID(), page.id)
    return id
  }
}
