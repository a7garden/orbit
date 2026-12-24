import type { View } from './model.ts'

export function sessionTabs(tabs: readonly string[], id: string) {
  const key = 'thread/' + id
  return tabs.filter(
    (k) => k === key || k === key + '/terminal' || k === key + '/shell' || k === key + '/browser',
  )
}

// Empty threads back model selection and tool panels, but are not conversation history.
// Only the window that opened a draft may keep it until its first run.
export function windowThreads(state: Pick<View, 'threads' | 'latest' | 'runs'>, drafts: ReadonlySet<string>) {
  const sent = new Set((state.latest ?? state.runs).map((r) => r.thread))
  const visible = state.threads.filter(
    (t) => t.kind !== 'project' || t.archived || sent.has(t.id) || drafts.has(t.id),
  )
  // Number open placeholders, not abandoned drafts in other windows or earlier launches.
  const counts = new Map<string | null, number>()
  return visible.map((t) => {
    if (!t.untitled || !drafts.has(t.id) || sent.has(t.id)) return t
    const n = (counts.get(t.project) ?? 0) + 1
    counts.set(t.project, n)
    return { ...t, name: n === 1 ? '새 대화' : '새 대화 ' + n }
  })
}
