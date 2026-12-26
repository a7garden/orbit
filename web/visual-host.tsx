import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { ArrowDownLeft, Maximize2, X, Check, ChevronLeft, ChevronRight } from 'lucide-react'
import type { VisualId, Widget } from '../shared/intelligence.ts'
import type { VisualSource } from '../shared/visual.ts'

export type VisualBinding = {
  draft?: (value: string) => boolean
  image?: (source: VisualSource) => Promise<string>
}
export const VisualContext = createContext<VisualBinding>({})
export type Spec<K extends VisualId> = Extract<Widget, { type: K }>
export type VisualViews = { [K in VisualId]?: ComponentType<{ spec: Spec<K> }> }

export function VisualDialog({
  title,
  children,
  close,
}: {
  title: string
  children: ReactNode
  close: () => void
}) {
  const element = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = element.current!
    const origin = document.activeElement
    dialog.showModal()
    return () => {
      dialog.close()
      if (origin instanceof HTMLElement && origin.isConnected) origin.focus({ preventScroll: true })
    }
  }, [])
  return createPortal(
    <dialog
      className="visual-dialog"
      ref={element}
      aria-label={title}
      onCancel={(e) => {
        // React events follow the component tree even through the viewer portal.
        // Escape should dismiss only the top image, not the scene underneath it.
        e.stopPropagation()
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        e.stopPropagation()
        if (e.target === element.current) close()
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="visual-frame">
        <div className="visual-header">
          <strong>{title}</strong>
          <button type="button" className="visual-icon" aria-label="닫기" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>,
    document.body,
  )
}

export function VisualFrame({
  title,
  children,
  selection,
}: {
  title: string
  children: ReactNode
  selection?: string
}) {
  const { draft } = useContext(VisualContext)
  const [expanded, expand] = useState(false)
  const [added, show] = useState('')
  const [error, fail] = useState(false)
  useEffect(() => {
    show('')
    fail(false)
  }, [selection])
  useEffect(() => {
    if (!added) return
    const id = window.setTimeout(() => show(''), 2000)
    return () => clearTimeout(id)
  }, [added])
  function append() {
    if (!selection || !draft || added) return
    if (!draft(title + ': ' + selection)) {
      fail(true)
      return
    }
    fail(false)
    show(selection)
    expand(false)
  }
  const content = (
    <>
      <div className="visual-body">{children}</div>
      {selection && draft && (
        <div className="visual-footer">
          <span aria-live="polite">
            {error
              ? '입력 한도를 넘습니다. 선택한 내용을 줄여 주세요.'
              : added
                ? '입력창에 추가했습니다.'
                : selection}
          </span>
          <button type="button" className="visual-apply" onClick={append} disabled={!!added}>
            {added ? <Check /> : <ArrowDownLeft />}입력창에 추가
          </button>
        </div>
      )}
    </>
  )
  return (
    <section className="visual-frame" aria-label={title}>
      <div className="visual-header">
        <strong>{title}</strong>
        <button
          type="button"
          className="visual-icon"
          onClick={() => expand(true)}
          aria-label="전체 화면으로 보기"
        >
          <Maximize2 />
        </button>
      </div>
      {content}
      {expanded && (
        <VisualDialog title={title} close={() => expand(false)}>
          {content}
        </VisualDialog>
      )}
    </section>
  )
}

// Roving focus, direct selection and a bounded horizontal swipe all use the
// same selection. A tap changes only the preview, never the conversation.
export function Scenes({
  labels,
  index,
  select,
  children,
}: {
  labels: string[]
  index: number
  select: (i: number) => void
  children: ReactNode
}) {
  const start = useRef<{ x: number; y: number } | undefined>(undefined)
  const tabs = useRef<HTMLDivElement>(null)
  function move(i: number, focus = false) {
    select(i)
    const row = tabs.current
    const next = row?.querySelectorAll('button')[i]
    if (!next || !row) return
    if (focus) next.focus({ preventScroll: true })
    const { left, right } = next.getBoundingClientRect()
    const rect = row.getBoundingClientRect()
    row.scrollLeft += left < rect.left ? left - rect.left : right > rect.right ? right - rect.right : 0
  }
  useLayoutEffect(() => {
    const row = tabs.current
    const next = row?.querySelectorAll('button')[index]
    if (row && next && row.scrollWidth > row.clientWidth) {
      const delta = next.getBoundingClientRect().left - row.getBoundingClientRect().left
      if (delta < 0 || delta + next.offsetWidth > row.clientWidth)
        row.scrollLeft += delta - (row.clientWidth - next.offsetWidth) / 2
    }
  }, [index])
  return (
    <>
      {labels.length > 1 && (
        <div className="visual-selector">
          <div
            className="visual-tabs"
            role="group"
            aria-label="항목 선택"
            ref={tabs}
            onKeyDown={(e) => {
              if (e.metaKey || e.altKey || e.ctrlKey) return
              const target =
                e.key === 'Home'
                  ? 0
                  : e.key === 'End'
                    ? labels.length - 1
                    : e.key === 'ArrowLeft'
                      ? Math.max(0, index - 1)
                      : e.key === 'ArrowRight'
                        ? Math.min(labels.length - 1, index + 1)
                        : null
              if (target !== null) {
                e.preventDefault()
                e.stopPropagation()
                move(target, true)
              }
            }}
          >
            {labels.map((label, i) => (
              <button
                type="button"
                key={i}
                aria-pressed={i === index}
                tabIndex={i === index ? 0 : -1}
                onClick={() => move(i)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="visual-steps">
            <button
              type="button"
              aria-label="이전 항목"
              className="visual-icon"
              disabled={!index}
              onClick={() => move(index - 1)}
            >
              <ChevronLeft />
            </button>
            <span>
              {index + 1}/{labels.length}
            </span>
            <button
              type="button"
              aria-label="다음 항목"
              className="visual-icon"
              disabled={index === labels.length - 1}
              onClick={() => move(index + 1)}
            >
              <ChevronRight />
            </button>
          </div>
        </div>
      )}
      <div
        key={index}
        className="visual-scene"
        aria-live="polite"
        onTouchStart={(e) => {
          const p = e.touches[0]
          const strip = (e.target as Element).closest('.visual-panels')
          start.current =
            e.touches.length === 1 && p.clientX > 24 && !(strip && strip.scrollWidth > strip.clientWidth)
              ? { x: p.clientX, y: p.clientY }
              : undefined
        }}
        onTouchEnd={(e) => {
          const from = start.current
          start.current = undefined
          if (!from || e.touches.length || !e.changedTouches.length) return
          const p = e.changedTouches[0],
            dx = p.clientX - from.x
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(p.clientY - from.y) * 2)
            move(Math.max(0, Math.min(labels.length - 1, index + (dx < 0 ? 1 : -1))))
        }}
        onTouchCancel={() => {
          start.current = undefined
        }}
      >
        {children}
      </div>
    </>
  )
}
