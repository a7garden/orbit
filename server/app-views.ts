import type { AppView } from '../shared/model.ts'

// Transport adapter, independent of action kind. Keep the existing top-level kind/columns for old sessions.
export function agentView(view: AppView, offset: number) {
  const { items, definition } = view
  const end = offset + 30
  return JSON.stringify({
    ...view,
    kind: definition.kind,
    columns: 'columns' in definition ? definition.columns : undefined,
    items: items.slice(offset, end),
    next: items.length > end ? end : null,
  })
}
