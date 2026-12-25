import { useEffect, useRef, type ReactNode, type TouchEvent } from 'react'
import { X, Users, Folder, MessagesSquare } from 'lucide-react'
import type { Thread } from './bridge.ts'
import { locale } from '../locale.ts'

export function shortTime(ms: number) {
  const date = new Date(ms)
  return date.toLocaleString(
    locale,
    date.toDateString() === new Date().toDateString()
      ? { hour: 'numeric', minute: '2-digit' }
      : { month: 'short', day: 'numeric' },
  )
}
export function Avatar({ thread: t }: { thread: Thread }) {
  const icon = t.icon?.match(/^crew:([0-8])$/)?.[1]
  return (
    <span className={'face ' + t.kind} aria-hidden>
      {t.main ? (
        <img src="axis.png" alt="" />
      ) : icon ? (
        <img src={'crew/' + icon + '.webp'} alt="" />
      ) : t.kind === 'room' ? (
        <Users />
      ) : t.project ? (
        <Folder />
      ) : t.kind === 'staff' ? (
        t.name.slice(0, 1)
      ) : (
        <MessagesSquare />
      )}
    </span>
  )
}
export function Sheet({
  title,
  close,
  children,
  locked = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  locked?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const gesture = useRef<number | undefined>(undefined)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  function move(e: TouchEvent) {
    if (gesture.current === undefined || locked) return
    const offset = Math.max(0, e.touches[0].clientY - gesture.current)
    ref.current!.style.translate = '-50% ' + offset + 'px'
  }
  function end(e: TouchEvent) {
    ref.current!.style.translate = ''
    if (!locked && gesture.current !== undefined && e.changedTouches[0].clientY - gesture.current > 80)
      close()
    gesture.current = undefined
  }
  return (
    <dialog
      className="drawer"
      aria-label={title}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        if (!locked) close()
      }}
      onClick={(e) => {
        if (!locked && e.target === ref.current && e.clientY < ref.current!.getBoundingClientRect().top)
          close()
      }}
    >
      <header
        onTouchStart={(e) => (gesture.current = e.touches[0].clientY)}
        onTouchMove={move}
        onTouchEnd={end}
        onTouchCancel={() => {
          gesture.current = undefined
          ref.current!.style.translate = ''
        }}
      >
        <h2>{title}</h2>
        <button className="tap soft" aria-label="닫기" disabled={locked} onClick={close}>
          <X />
        </button>
      </header>
      <div className="drawer-body">{children}</div>
    </dialog>
  )
}
export function Loading() {
  return (
    <div className="loading" role="status">
      <span className="spinner" />
      불러오는 중…
    </div>
  )
}
