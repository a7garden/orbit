import { active, type View } from './model.ts'

export const signalOrder = ['확인 필요', '읽지 않음', '실행 중', ''] as const
export function rankSignals<T extends { signal: (typeof signalOrder)[number] }>(rows: readonly T[]) {
  return rows.slice().sort((a, b) => signalOrder.indexOf(a.signal) - signalOrder.indexOf(b.signal))
}
export function threadSignals(state: Pick<View, 'runs' | 'latest'>) {
  const signals = new Map<string, (typeof signalOrder)[number]>()
  for (const row of state.latest ?? []) {
    if (row.phase === 'failed' || row.phase === 'uncertain') signals.set(row.thread, '확인 필요')
  }
  for (const r of state.runs) {
    const signal =
      r.phase === 'approval' || r.offers?.some((o) => o.status === 'pending')
        ? '확인 필요'
        : r.unread
          ? '읽지 않음'
          : active(r.phase)
            ? '실행 중'
            : ''
    if (signalOrder.indexOf(signal) < signalOrder.indexOf(signals.get(r.thread) ?? ''))
      signals.set(r.thread, signal)
  }
  return signals
}

// The thread rail is a projection of open tabs, not a second copy of session history.
// Navigating to a finished conversation must never promote it to active.
export function sessionBucket(
  tabs: ReadonlySet<string>,
  id: string,
  phase: View['runs'][number]['phase'] | undefined,
  status: string,
) {
  if (!tabs.has('thread/' + id)) return null
  if (status === '일시 정지') return null
  if (status || phase === 'approval' || phase === 'queued' || (phase && active(phase))) return 'active'
  if (phase === 'done') return 'done'
  if (phase === undefined) return 'active'
  return null
}
