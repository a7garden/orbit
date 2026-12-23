import type { View } from './model.ts'
export function summarizeUsage(state: Pick<View, 'threads' | 'usage'>, by: 'thread' | 'project' | 'model') {
  const groups = new Map<
    string,
    { key: string; name: string; input: number; output: number; total: number }
  >()
  for (const [session, stats] of Object.entries(state.usage ?? {})) {
    const thread = state.threads.find((t) => t.id === session.split(':')[0])
    if (!thread) continue
    const key = by === 'thread' ? thread.id : by === 'model' ? stats.model : (thread.project ?? '')
    const group = groups.get(key) ?? {
      key,
      name: by === 'thread' ? thread.name : key || '개인 · 단체방',
      input: 0,
      output: 0,
      total: 0,
    }
    group.total += stats.total
    group.input += stats.input
    group.output += stats.output
    groups.set(key, group)
  }
  return [...groups.values()].sort((a, b) => b.total - a.total)
}
