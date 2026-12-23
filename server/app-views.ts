import type { DatabaseSync } from 'node:sqlite'
import type { AppView, ProjectApp, WorkPage } from '../shared/model.ts'

// Read-only host projections. Expose only the data intended for both the UI and authorized agents.
// No provider is allowed to dispatch an action (including a prompt) while inspecting it.
type Action = ProjectApp['actions'][number]
type Source = { db: DatabaseSync; project: string; page?: WorkPage; items: AppView['items'] }
type Provider<K extends Action['kind']> = {
  live: boolean
  read: (source: Source, action: Extract<Action, { kind: K }>) => AppView['items']
}
const views: { [K in Action['kind']]: Provider<K> } = {
  board: { live: false, read: ({ items }) => items },
  prompt: { live: false, read: () => [] },
  threads: {
    live: true,
    read: ({ db, project }) =>
      db
        .prepare("SELECT id,name,paused FROM threads WHERE project=? AND kind='project' ORDER BY rowid DESC")
        .all(project) as AppView['items'],
  },
  runs: {
    live: true,
    read: ({ db, project }, action) =>
      db
        .prepare(
          "SELECT r.id,r.thread,t.name,r.title,r.phase,r.created,r.finished FROM runs r JOIN threads t ON t.id=r.thread WHERE t.project=? AND t.kind='project' ORDER BY r.rowid DESC LIMIT ?",
        )
        .all(project, action.limit) as AppView['items'],
  },
}

export function appView<K extends Action['kind']>(
  source: Source,
  definition: Extract<Action, { kind: K }>,
): AppView {
  const provider: Provider<K> = views[definition.kind as K]
  return { definition, live: provider.live, items: provider.read(source, definition) }
}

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
