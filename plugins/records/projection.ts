import type { ThingItems } from '../../shared/thing.ts'
import type { Records, RecordView } from './contract.ts'

type Field = Records['fields'][number]
export const display = (value: unknown) =>
  value === null ? '—' : typeof value === 'boolean' ? (value ? '예' : '아니요') : String(value)
export function options(field: Field) {
  return field.type === 'flag' ? [false, true] : field.type === 'choice' ? field.options : []
}
const collator = new Intl.Collator('ko', { numeric: true, sensitivity: 'base' })
// A projection never changes persisted item order or the agent's paginated data.
export function projectRows(
  fields: Field[],
  view: RecordView,
  items: ThingItems,
  query: string,
  filter: string,
) {
  const search = query.trim().toLowerCase()
  const rows = items.filter((row) => {
    if (view.filterBy && filter && String(row[view.filterBy]) !== filter) return false
    return !view.search || !search || fields.some((f) => display(row[f.key]).toLowerCase().includes(search))
  })
  const { sort, groupBy } = view
  if (sort) {
    const field = fields.find((f) => f.key === sort.field)!
    const choices = options(field).map(String)
    rows.sort((a, b) => {
      const left = a[field.key],
        right = b[field.key]
      if (left === null || right === null) return Number(left === null) - Number(right === null)
      const order = choices.length
        ? choices.indexOf(String(left)) - choices.indexOf(String(right))
        : field.type === 'number'
          ? Number(left) - Number(right)
          : collator.compare(String(left), String(right))
      return sort.direction === 'desc' ? -order : order
    })
  }
  const groups = groupBy
    ? options(fields.find((f) => f.key === groupBy)!)
        .map((value) => ({
          label: display(value),
          items: rows.filter((row) => row[groupBy] === value),
        }))
        .filter((group) => group.items.length)
    : [{ label: '', items: rows }]
  return { count: rows.length, groups }
}
