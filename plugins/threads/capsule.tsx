import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronUp, type LucideIcon } from 'lucide-react'
import { capsuleLayout, type Selection, type Slot } from './capsule-state.ts'
import './capsule.css'

export type Face = {
  label: string
  icon: LucideIcon
  tone?: 'warn' | 'red' | 'ok' | 'muted'
  spinning?: boolean
  meta?: ReactNode
  action?: ReactNode
  detail?: ReactNode
  summary?: string
  shortLabel?: string
}

type Props = {
  faces: Partial<Record<Slot, Face>>
  decision: string
  target?: Slot
  focus?: string
  passive?: boolean
}

export function Capsule({ faces, decision, target, focus, passive }: Props) {
  const [selection, select] = useState<Selection>({ page: null, decision: '' })
  const { slots, pages, primary, retained, page, key, urgent, compactNav, shortcuts } = capsuleLayout(
    faces,
    selection,
    decision,
  )
  if (selection.decision !== decision || selection.page !== retained) select({ page: retained, decision })
  const show = (next: Slot | null) => select({ page: next, decision })
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const id = useId()

  useLayoutEffect(() => {
    if (!target || passive) return
    const reveal = () => select((previous) => ({ ...previous, page: target }))
    reveal()
    window.addEventListener('orbit-refocus', reveal)
    return () => window.removeEventListener('orbit-refocus', reveal)
  }, [focus, target, passive])
  useLayoutEffect(() => {
    if (!page || !panel.current) return
    panel.current.scrollTop = 0
    if (focus && page === target && !passive) {
      const item = panel.current.querySelector<HTMLElement>('[data-turn="' + focus + '"]')
      item?.focus({ preventScroll: true })
      item?.scrollIntoView({ block: 'nearest' })
    }
  }, [page, focus, target, passive])

  useEffect(() => {
    const node = root.current
    if (!node || !page || passive) return
    const chat = node.closest('.chat')!
    function outside(e: PointerEvent) {
      if (e.target instanceof Node && chat.contains(e.target) && !node?.contains(e.target))
        select({ page: null, decision })
    }
    function escape(e: KeyboardEvent) {
      if (
        e.key !== 'Escape' ||
        e.defaultPrevented ||
        e.isComposing ||
        document.querySelector('dialog[open],:popover-open:not(#orbit-hint)')
      )
        return
      const inside = node?.contains(document.activeElement)
      if (!inside && !chat.contains(document.activeElement) && document.activeElement !== document.body)
        return
      if (!inside && chat.querySelector('.file-mentions,.room-mentions,.slash-menu')) return
      e.stopPropagation()
      e.preventDefault()
      select({ page: null, decision })
      if (inside) trigger.current?.focus({ preventScroll: true })
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [page, decision, passive])

  // Size from the bottom edge: opening a decision never moves the editor,
  // and the current line stays in view as a short label changes length.
  const size = useRef<{ width: number; height: number } | undefined>(undefined)
  const motion = useRef<Animation | undefined>(undefined)
  const face = faces[key]
  useLayoutEffect(() => {
    const node = root.current
    if (!node || !page) return
    const chat = node.closest('.chat')!
    const fit = () => {
      const available = node.parentElement!.getBoundingClientRect().top - chat.getBoundingClientRect().top - 8
      node.style.setProperty('--capsule-room', Math.max(72, Math.floor(available)) + 'px')
    }
    fit()
    const resize = new ResizeObserver(fit)
    resize.observe(chat)
    resize.observe(node.closest('.composer')!)
    return () => resize.disconnect()
  }, [page])
  useLayoutEffect(() => {
    const node = root.current
    // A second change can arrive mid-transition (e.g. question during a tool
    // call). Start at the painted size instead of snapping to the old target.
    const from =
      node && motion.current?.playState === 'running'
        ? { width: node.offsetWidth, height: node.offsetHeight }
        : size.current
    motion.current?.cancel()
    if (!node) {
      size.current = undefined
      return
    }
    const to = { width: node.offsetWidth, height: node.offsetHeight }
    size.current = to
    if (
      !from ||
      (from.width === to.width && from.height === to.height) ||
      document.documentElement.classList.contains('less-motion') ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return
    const box = ({ width, height }: typeof to) => ({ width: width + 'px', height: height + 'px' })
    motion.current = node.animate([box(from), box(to)], {
      duration: to.height > from.height ? 220 : 170,
      easing: 'cubic-bezier(.2,.8,.2,1)',
    })
  }, [page, key, face?.label, slots.join(',')])

  if (!face) return null
  const Glyph = face.icon
  const expandable = pages.length > 0

  const content = (
    <>
      <Glyph key={key} className={face.spinning ? 'spin' : undefined} aria-hidden size={15} />
      <span className="truncate">{page && face.shortLabel ? face.shortLabel : face.label}</span>
      {face.meta != null && <span className="capsule-meta">{face.meta}</span>}
      {expandable && <ChevronUp size={13} className="capsule-chevron" aria-hidden />}
    </>
  )
  return (
    <div className="capsule-anchor">
      <div
        className="work-capsule"
        data-open={!!page}
        data-tone={face.tone}
        data-state={key}
        ref={root}
        role="group"
        aria-label="작업 상태"
      >
        <div className="capsule-face">
          {expandable ? (
            <button
              className="plain capsule-toggle"
              type="button"
              ref={trigger}
              aria-expanded={!!page}
              aria-controls={id}
              onClick={() => show(page ? null : pages[0])}
            >
              {content}
            </button>
          ) : (
            <span className="capsule-toggle">{content}</span>
          )}
          {!(key === 'resume' && page) && face.action}
          {shortcuts.map((slot) => {
            const other = faces[slot]!
            const title = [other.shortLabel || other.label, other.summary].filter(Boolean).join(' ')
            const Icon = other.icon
            return (
              <button
                key={slot}
                className="plain capsule-shortcut"
                type="button"
                aria-label={title}
                title={title}
                aria-controls={id}
                onClick={() => show(slot)}
              >
                <Icon size={14} aria-hidden />
                {other.summary}
              </button>
            )
          })}
        </div>
        <div className="capsule-panel" id={id} hidden={!page}>
          {!compactNav && !urgent && (
            <div className="capsule-switch">
              {pages.map((slot) => {
                const item = faces[slot]!
                return (
                  <button
                    key={slot}
                    type="button"
                    className="plain"
                    aria-pressed={page === slot}
                    onClick={() => show(slot)}
                  >
                    {item.shortLabel || item.label}
                    {item.summary && ' ' + item.summary}
                  </button>
                )
              })}
            </div>
          )}
          <div ref={panel} className="capsule-body">
            {pages.map((slot) => (
              <div hidden={page !== slot} key={slot}>
                {faces[slot]!.detail}
              </div>
            ))}
          </div>
        </div>
        <span
          className="capsule-announcement"
          role={primary === 'error' ? 'alert' : 'status'}
          aria-atomic="true"
        >
          {faces[primary]?.label}
        </span>
      </div>
    </div>
  )
}
