import { active } from '../../shared/model.ts'
import type { Snapshot, Thread } from './bridge.ts'
export type Item = Snapshot['alerts'][number]
export function bucket(item: Item) {
  if (item.question || item.phase === 'approval') return 0
  if (item.phase === 'uncertain' || item.phase === 'failed') return 1
  if (item.unread) return 2
  return 3
}
export function inbox(items: Item[]) {
  return [...items].sort((a, b) => bucket(a) - bucket(b) || b.created - a.created)
}
export function conversations(threads: Thread[], pins: string[], search: string) {
  const term = search.trim().toLocaleLowerCase()
  return threads
    .filter(
      (t) =>
        !term ||
        [t.name, t.role, t.project, t.latest?.title, t.latest?.prompt].some((value) =>
          value?.toLocaleLowerCase().includes(term),
        ),
    )
    .sort(
      (a, b) =>
        Number(pins.includes(b.id)) - Number(pins.includes(a.id)) ||
        Number(!!b.main) - Number(!!a.main) ||
        (b.latest?.created ?? 0) - (a.latest?.created ?? 0),
    )
}
// Keep attention items first. Don't repeat those same chats as shortcuts.
export function shortcuts(state: Pick<Snapshot, 'threads' | 'alerts'>, pins: string[]) {
  const visible = new Set(state.alerts.map((item) => item.thread))
  return conversations(
    state.threads.filter((t) => !visible.has(t.id) && !t.paused),
    pins,
    '',
  )
    .sort(
      (a, b) =>
        Number(pins.includes(b.id)) - Number(pins.includes(a.id)) ||
        (b.latest?.created ?? 0) - (a.latest?.created ?? 0),
    )
    .slice(0, 4)
}
export function currentRun(state: Snapshot | undefined, thread?: string) {
  return state?.runs.find((r) => thread && active(r.phase))
}

export function routeFor(device: string, notice: { device?: string; thread?: string; run?: string }) {
  if (device !== notice.device || !notice.thread || !notice.run) return
  return { thread: notice.thread, focus: notice.run }
}
