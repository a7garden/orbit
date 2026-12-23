import type { Records, Condition } from './contract.ts'
import type { ThingItems } from '../../shared/thing.ts'

export type Links = Record<string, { id: string; label: string; page?: string }[]>
export const matches = (row: ThingItems[number], when?: Condition) => !when || row[when.field] === when.equals
export function valuesFor(def: Records, rows: ThingItems): ThingItems {
  if (!def.view?.computed?.length) return rows
  return rows.map((row) => {
    const output = { ...row }
    for (const c of def.view!.computed!) {
      const a = Number(row[c.left]),
        b = Number(row[c.right])
      const result =
        c.op === 'add' ? a + b : c.op === 'subtract' ? a - b : c.op === 'multiply' ? a * b : a / b
      output[c.key] = Number.isFinite(result) ? result : null
    }
    return output
  })
}
export function metric(rows: ThingItems, op: 'count' | 'sum' | 'average', field?: string) {
  if (op === 'count') return rows.length
  const nums = rows.map((r) => r[field!]).filter((v): v is number => typeof v === 'number')
  const total = nums.reduce((a, b) => a + b, 0)
  const result = op === 'sum' ? total : total / nums.length
  return Number.isFinite(result) ? result : null
}
export function displayFields(def: Records): Records['fields'] {
  return [
    ...def.fields,
    ...(def.view?.computed ?? []).map(({ key, label }) => ({ key, label, type: 'number' as const })),
  ]
}
export function linkRows(def: Records, items: ThingItems, links: Links) {
  const references = def.fields
    .filter((f) => f.type === 'reference')
    .map((f) => ({ key: f.key, labels: new Map(links[f.key]?.map((o) => [o.id, o.label])) }))
  return !references.length
    ? items
    : items.map((row) => {
        const shown = { ...row }
        for (const { key, labels } of references) shown[key] = labels.get(String(row[key])) ?? row[key]
        return shown
      })
}
