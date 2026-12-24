import type { DatabaseSync, SQLInputValue } from 'node:sqlite'
import { transcriptExcerpt } from '../shared/transcript.ts'
import type { Direction } from '../shared/model.ts'
import type { MessageHit, MessageResults, SearchQuery } from '../shared/preferences.ts'

// Search the complete transcript, not the UI's most recent page. Do not index private run context.
export function messages(db: DatabaseSync, filter: SearchQuery): MessageResults {
  const where = ['queue_item>=0']
  const args: SQLInputValue[] = []
  for (const [key, clause] of [
    ['thread', 'thread=?'],
    ['project', 'thread IN (SELECT id FROM threads WHERE project=?)'],
    ['phase', 'phase=?'],
    ['from', 'created>=?'],
    ['until', 'created<?'],
    ['before', 'rowid<?'],
  ] as const) {
    if (filter[key] !== undefined) {
      where.push(clause)
      args.push(filter[key])
    }
  }
  const q = filter.q.toLowerCase()
  if (q) {
    where.push(
      `(instr(orbit_lower(prompt),?) OR instr(orbit_lower(result),?) OR instr(orbit_lower(title),?)
       OR EXISTS (SELECT 1 FROM json_each(runs.steering) d WHERE instr(orbit_lower(json_extract(d.value,'$.prompt')),?)
         OR instr(orbit_lower(json_extract(d.value,'$.priorReply')),?)))`,
    )
    args.push(q, q, q, q, q)
  }
  const rows = db
    .prepare(
      `SELECT rowid AS cursor,id,thread,phase,created,prompt,result,title,steering FROM runs
 WHERE ${where.join(' AND ')} ORDER BY rowid DESC LIMIT 41`,
    )
    .iterate(...args)
  const hits: MessageHit[] = []
  for (const row of rows) {
    if (hits.length === 40) return { hits, more: true }
    const { prompt, result, title, steering, ...hit } = row
    const directions: Direction[] = typeof steering === 'string' ? JSON.parse(steering) : []
    hits.push({
      ...hit,
      snippet: transcriptExcerpt(q, [prompt, result, title], directions) ?? '',
    } as MessageHit)
  }
  return { hits, more: false }
}
