import type { DatabaseSync } from 'node:sqlite'
import type { Records } from '../plugins/records/contract.ts'
import type { Links } from '../plugins/records/values.ts'
import type { ThingItems, ThingRef } from '../shared/thing.ts'
import { InputError } from './input-error.ts'

// Links never cross an app, action or project boundary. Resolve row IDs against current pages, not client labels.
export function recordLinks(
  db: DatabaseSync,
  page: ThingRef,
  def: Records,
  items: ThingItems,
  check = false,
) {
  const links: Links = {}
  for (const field of def.fields) {
    if (field.type !== 'reference') continue
    const ids = new Set(items.map((item) => String(item[field.key])))
    const rows = db
      .prepare(
        `SELECT p.id AS page,p.name AS name,j.value AS item FROM project_pages p,json_each(p.items) j
   WHERE p.project=? AND p.app=? AND p.action=? ORDER BY p.rowid,j.key`,
      )
      .iterate(page.project, page.app, field.target)
    const options: Links[string] = []
    for (const row of rows) {
      if (!ids.size && (check || options.length >= 500)) break
      const item = JSON.parse(String(row.item))
      const used = ids.delete(item.id)
      if (!check && (used || options.length < 500))
        options.push({
          id: item.id,
          page: String(row.page),
          label: String(row.name) + ' · ' + String(item[field.display]),
        })
    }
    if (ids.size) throw new InputError('연결할 항목을 같은 프로젝트의 지정된 페이지에서 선택하세요.')
    links[field.key] = options
  }
  return links
}
export function guardRemoval(db: DatabaseSync, page: ThingRef, definitions: Records[]) {
  for (const def of definitions)
    for (const f of def.fields) {
      if (f.type !== 'reference' || f.target !== page.action) continue
      const found = db
        .prepare(
          `SELECT 1 FROM project_pages p,json_each(p.items) source
    WHERE p.project=? AND p.app=? AND p.action=? AND json_extract(source.value,?) IN
    (SELECT json_extract(target.value,'$.id') FROM project_pages dest,json_each(dest.items) target WHERE dest.id=?) LIMIT 1`,
        )
        .get(page.project, page.app, def.id, '$.' + f.key, page.id)
      if (found) throw new InputError('다른 페이지에서 이 항목을 참조합니다. 연결을 먼저 변경하세요.')
    }
}
