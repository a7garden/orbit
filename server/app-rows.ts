import type { DatabaseSync, SQLInputValue } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { rowsCommand } from '../plugins/studio/contract.ts'
import type { Command } from '../shared/model.ts'
import { InputError } from './input-error.ts'

type Rows = Extract<Command, { type: 'studio.rows' }>
export function appRows(db: DatabaseSync, input: Rows) {
  const { id, release, revision, table, query } = rowsCommand.parse(input)
  const current = db
    .prepare(
      `SELECT c.app FROM project_pages p JOIN studio_views v ON v.project=p.project AND v.target=p.id
 JOIN studio_catalog c ON c.release=v.release WHERE p.id=? AND p.revision=? AND v.release=?`,
    )
    .get(id, revision, release)
  if (!current) throw new InputError('앱 또는 페이지가 변경됐습니다.')
  const scope = [id, current.app!, table]
  const base = 'page=? AND app=? AND collection=?'
  if (query.op === 'list') {
    const args: SQLInputValue[] = [...scope]
    let filter = base
    for (const [k, v] of Object.entries(query.where ?? {})) {
      if (k === 'id') {
        filter += ' AND id IS ?'
        args.push(typeof v === 'string' ? v : null)
        continue
      }
      filter += " AND json_extract(data,?) IS json_extract(?,'$') AND json_type(data,?) IS json_type(?)"
      const path = '$.' + k,
        raw = JSON.stringify(v)
      args.push(path, raw, path, raw)
    }
    if (query.search) {
      filter +=
        ' AND EXISTS (SELECT 1 FROM json_each(studio_rows.data) j WHERE instr(lower(CAST(j.value AS TEXT)),lower(?))>0)'
      args.push(query.search)
    }
    const summary = db
      .prepare('SELECT count(*) AS count,total(json_extract(data,?)) AS sum FROM studio_rows WHERE ' + filter)
      .get('$.' + (query.sum ?? 'id'), ...args)!
    const sort = query.order
      ? (query.order === 'id' ? 'id' : 'json_extract(data,?)') + (query.desc ? ' DESC' : ' ASC') + ', '
      : ''
    if (query.order && query.order !== 'id') args.push('$.' + query.order)
    const rows = db
      .prepare(
        'SELECT id,data FROM studio_rows WHERE ' + filter + ' ORDER BY ' + sort + 'rowid LIMIT ? OFFSET ?',
      )
      .all(...args, query.limit ?? 40, query.offset ?? 0)
      .map((r) => ({ ...JSON.parse(String(r.data)), id: r.id }))
    return { id, revision, value: { rows, ...summary } }
  }
  const key = query.op === 'insert' ? randomUUID() : query.id
  if (query.op === 'remove') {
    if (!db.prepare('DELETE FROM studio_rows WHERE ' + base + ' AND id=?').run(...scope, key).changes)
      throw new InputError('행을 찾지 못했습니다.')
  } else {
    const row =
      query.op === 'update'
        ? db.prepare('SELECT data FROM studio_rows WHERE ' + base + ' AND id=?').get(...scope, key)
        : undefined
    if (query.op === 'update' && !row) throw new InputError('행을 찾지 못했습니다.')
    const old = JSON.parse(String(row?.data ?? '{}'))
    const values = { ...old, ...query.values }
    if (isDeepStrictEqual(values, old)) return { id, revision, value: { id: key } }
    const json = JSON.stringify(values)
    if (Object.keys(values).length > 64 || Buffer.byteLength(json) > 8192)
      throw new InputError('행은 64개 필드, 8 KiB 이내여야 합니다.')
    if (
      !row &&
      db
        .prepare('SELECT 1 FROM studio_rows WHERE page=? AND app=? LIMIT 1 OFFSET 99999')
        .get(id, current.app!)
    )
      throw new InputError('페이지별 최대 10만 행입니다.')
    db.prepare(
      'INSERT INTO studio_rows VALUES(?,?,?,?,?) ON CONFLICT(page,app,collection,id) DO UPDATE SET data=excluded.data',
    ).run(...scope, key, json)
  }
  const next = randomUUID()
  db.prepare('UPDATE project_pages SET revision=? WHERE id=?').run(next, id)
  return { id, revision: next, value: { id: key } }
}
