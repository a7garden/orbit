import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ArrowUpCircle, Bell, CircleAlert, X } from 'lucide-react'

export type Toast = {
  id: string
  title: string
  kind?: 'update' | 'warning' | 'notice'
  action?: { label: string; run: () => void }
  duration?: number
}
let queue: Toast[] = []
const listeners = new Set<() => void>()
function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
function publish(next: Toast[]) {
  queue = next
  for (const fn of listeners) fn()
}
export function dismissToast(id: string) {
  if (queue.some((item) => item.id === id)) publish(queue.filter((item) => item.id !== id))
}
export function toast(item: Toast) {
  publish([item, ...queue.filter((t) => t.id !== item.id)].slice(0, 3))
}
function Message({ item }: { item: Toast }) {
  const [hover, setHover] = useState(false)
  const [focus, setFocus] = useState(false)
  const Icon = item.kind === 'warning' ? CircleAlert : item.kind === 'update' ? ArrowUpCircle : Bell
  useEffect(() => {
    if (hover || focus || item.duration === 0) return
    const timer = setTimeout(() => dismissToast(item.id), item.duration ?? (item.action ? 8000 : 4500))
    return () => clearTimeout(timer)
  }, [item, hover, focus])
  return (
    <div
      className="system-toast"
      data-tone={item.kind}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      onFocus={() => setFocus(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocus(false)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          dismissToast(item.id)
        }
      }}
    >
      <Icon aria-hidden size={16} />
      <span role={item.kind === 'warning' ? 'alert' : 'status'}>{item.title}</span>
      {item.action && (
        <button
          type="button"
          className="plain toast-action"
          onClick={() => {
            dismissToast(item.id)
            item.action?.run()
          }}
        >
          {item.action.label}
        </button>
      )}
      <button type="button" className="icon" aria-label="알림 닫기" onClick={() => dismissToast(item.id)}>
        <X size={14} />
      </button>
    </div>
  )
}
export function ToastViewport() {
  const items = useSyncExternalStore(subscribe, () => queue)
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const node = ref.current
    if (!node || !items.length || !node.showPopover) return
    if (!node.matches(':popover-open')) node.showPopover()
    return () => {
      if (node.isConnected && node.matches(':popover-open')) node.hidePopover()
    }
  }, [!!items.length])
  if (!items.length) return null
  return (
    <div ref={ref} popover="manual" className="toast-viewport">
      {items.map((item) => (
        <Message item={item} key={item.id} />
      ))}
    </div>
  )
}
