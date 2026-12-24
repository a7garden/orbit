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
