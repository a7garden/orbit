import type { DatabaseSync } from 'node:sqlite'
import {
  definitions,
  valueSchema,
  fieldSchema,
  type PluginPackage,
  type Records,
} from '../plugins/records/contract.ts'
import type { ThingItems } from '../shared/thing.ts'
import { InputError } from './input-error.ts'

const invalid = () => new InputError('기존 페이지의 필드를 보존할 수 있는 이전 계획이 필요합니다.')
// Only reversible one-to-one renames and typed additions. No scripts, truncation or coercion.
function converter(before: Records, after: Records, plan: PluginPackage['migration'], reverse: boolean) {
  const source = reverse ? after : before,
    target = reverse ? before : after
  const mapping = new Map(source.fields.map((f) => [f.key, f]))
  const steps = plan?.steps.filter((s) => s.action === before.id) ?? []
  if (!steps.length && JSON.stringify(before.fields) !== JSON.stringify(after.fields)) throw invalid()
  for (const s of steps) {
    if (s.type === 'rename') {
      const old = mapping.get(s.field)
      if (!old || mapping.has(s.to)) throw invalid()
      mapping.delete(s.field)
      mapping.set(s.to, { ...old, key: s.to })
    } else {
      const f = target.fields.find((f) => f.key === s.field)
      if (!f || mapping.has(s.field)) throw invalid()
      mapping.set(s.field, f)
    }
  }
  if (
    mapping.size !== target.fields.length ||
    target.fields.some((f) => JSON.stringify(f) !== JSON.stringify(mapping.get(f.key)))
  )
    throw invalid()
  const schema = valueSchema(after)
  return (items: ThingItems) =>
    items.map(({ id, ...row }) => {
      for (const s of steps) {
        if (s.type === 'rename') {
          const from = reverse ? s.to : s.field,
            to = reverse ? s.field : s.to
          row[to] = row[from]
          delete row[from]
        } else {
          const value = fieldSchema(target.fields.find((f) => f.key === s.field)!).parse(s.value)
          if (reverse) {
            if (row[s.field] !== value)
              throw new InputError('새 필드에 변경된 데이터가 있어 이전 버전으로 복원할 수 없습니다.')
            delete row[s.field]
          } else row[s.field] = value
        }
      }
      const parsed = schema.safeParse(row)
      if (!parsed.success) throw invalid()
      return { id, ...parsed.data }
    })
}
export function migrate(db: DatabaseSync, project: string, current: PluginPackage, next: PluginPackage) {
  if (current.version === next.version) return
  const forward = next.migration?.from === current.version
  const reverse = current.migration?.from === next.version
  const plan = forward ? next.migration : reverse ? current.migration : undefined
  const from = definitions(current),
    to = definitions(next)
  const pages = db
    .prepare('SELECT id,action,items FROM project_pages WHERE project=? AND app=?')
    .all(project, current.id)
  const updates: [string, string][] = []
  for (const before of from) {
    const affected = pages.filter((p) => p.action === before.id)
    const after = to.find((d) => d.id === before.id)
    if (!affected.length && !plan?.steps.some((s) => s.action === before.id)) continue
    if (!after) throw invalid()
    if (
      JSON.stringify(before.fields) === JSON.stringify(after.fields) &&
      !plan?.steps.some((s) => s.action === before.id)
    )
      continue
    const convert = converter(before, after, plan, reverse)
    for (const page of affected)
      updates.push([JSON.stringify(convert(JSON.parse(String(page.items)))), String(page.id)])
  }
  if (plan?.steps.some((s) => !from.some((p) => p.id === s.action))) throw invalid()
  const update = db.prepare('UPDATE project_pages SET items=? WHERE id=?')
  for (const [items, id] of updates) update.run(items, id)
}
