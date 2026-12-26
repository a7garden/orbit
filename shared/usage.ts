import type { View } from './model.ts'
export function summarizeUsage(
  state: Pick<View, 'threads' | 'usage'> & Partial<Pick<View, 'automations'>>,
  by: 'thread' | 'project' | 'model' | 'automation',
) {
  const groups = new Map<
    string,
    { key: string; name: string; input: number; output: number; total: number }
  >()
  for (const [session, stats] of Object.entries(state.usage ?? {})) {
    const [id, scope, automation] = session.split(':')
    if (by === 'automation' && (scope !== 'automation' || !automation)) continue
    const thread = state.threads.find((t) => t.id === id)
    if (!thread) continue
    const rows =
      by === 'model'
        ? Object.entries(stats.models ?? { [stats.model]: stats })
        : [
            [
              by === 'automation' ? automation : by === 'thread' ? thread.id : (thread.project ?? ''),
              stats,
            ] as const,
          ]
    for (const [key, usage] of rows) {
      const group = groups.get(key) ?? {
        key,
        name:
          by === 'automation'
            ? (state.automations?.find((a) => a.id === key)?.name ?? key)
            : by === 'thread'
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

export function providerUsage(state: Pick<View, 'threads' | 'usage' | 'quota'>, now: number) {
  const groups = new Map<string, ReturnType<typeof summarizeUsage>>()
  const windows =
    state.quota?.windows.filter((w) => w.resetAt > now).sort((a, b) => a.minutes - b.minutes) ?? []
  if (windows.length) groups.set('openai-codex', [])
  for (const row of summarizeUsage(state, 'model')) {
    if (!row.total && !row.input && !row.output) continue
    const id = row.key.includes('/') ? row.key.split('/')[0] : 'unknown'
    if (!groups.has(id)) groups.set(id, [])
    groups.get(id)!.push(row)
  }
  return Array.from(groups, ([id, models]) => ({
    id,
    models,
    total: models.reduce((sum, m) => sum + m.total, 0),
    windows: id === 'openai-codex' ? windows : [],
  }))
}
