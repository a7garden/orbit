import type { mobileView } from '../../server/mobile.ts'
import type { Progress } from '../../shared/model.ts'

export type Connection = {
  address: string
  id: string
  machine: string
  expires: number
  sample?: import('./sample.ts').Sample
}
export async function mobileAction(host: Connection, body: object) {
  return host.sample ? host.sample.action(body) : native('action', body, host.id)
}
export type Snapshot = ReturnType<typeof mobileView> & {
  machine: string
  version: string
  expires: number
  pushReady: boolean
  push: boolean
  completed: boolean
}
export type Thread = Snapshot['threads'][number]
export type Turn = Snapshot['runs'][number]
export type ResponseMap = {
  boot: { layout: Layout; connection?: Connection }
  pair: Connection
  notice: { device?: string; thread?: string; run?: string }
  scan: { address: string; code: string }
  state: Snapshot
  visual: { data: string }
  watch: { version: string; progress?: Progress }
  action: { id: string }
  pause: void
  feedback: void
  route: void
  pins: { ids: string[] }
  push: void
  test: void
  disconnect: void
  forget: void
}
type Layout = { top: number; bottom: number; left: number; right: number; size: number; reduce: boolean }
declare global {
  interface Window {
    webkit: { messageHandlers: { orbit: { postMessage: (message: object) => Promise<any> } } }
  }
}
export async function native<K extends keyof ResponseMap>(
  method: K,
  body: object = {},
  device?: string,
): Promise<ResponseMap[K]> {
  const reply = await window.webkit.messageHandlers.orbit.postMessage({
    method,
    body,
    device: device ?? null,
  })
  if (reply?.failure) throw Error(reply.failure)
  return reply
}
export function layout(insets: Layout) {
  const root = document.documentElement
  for (const side of ['top', 'bottom', 'left', 'right'] as const)
    root.style.setProperty('--safe-' + side, insets[side] + 'px')
  root.style.setProperty('--text-size', Math.min(27, Math.max(16, insets.size)) + 'px')
  root.classList.toggle('less-motion', insets.reduce)
}
export function event<T>(name: string, listener: (data: T) => void) {
  const handler = (e: Event) => listener((e as CustomEvent<T>).detail)
  window.addEventListener('orbit:' + name, handler)
  return () => window.removeEventListener('orbit:' + name, handler)
}
if (typeof window !== 'undefined') event<Layout>('layout', layout)
