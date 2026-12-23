import type { View } from './model.ts'
export function summarizeUsage(state: Pick<View, 'threads' | 'usage'>, by: 'thread' | 'project' | 'model') {
  const groups = new Map<
    string,
    { key: string; name: string; input: number; output: number; total: number }
  >()
  for (const [session, stats] of Object.entries(state.usage ?? {})) {
    const thread = state.threads.find((t) => t.id === session.split(':')[0])
    if (!thread) continue
    const rows =
      by === 'model'
        ? Object.entries(stats.models ?? { [stats.model]: stats })
        : [[by === 'thread' ? thread.id : (thread.project ?? ''), stats] as const]
    for (const [key, usage] of rows) {
      const group = groups.get(key) ?? {
        key,
        name:
          by === 'thread'
            ? thread.name
            : by === 'model' && key === 'unknown'
              ? '모델 미상'
              : key || '개인 · 단체방',
        input: 0,
        output: 0,
        total: 0,
      }
      group.total += usage.total
      group.input += usage.input
      group.output += usage.output
      groups.set(key, group)
    }
  }
  return [...groups.values()].sort((a, b) => b.total - a.total)
}
