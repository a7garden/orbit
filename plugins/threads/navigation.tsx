import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { markerIndices, readingIndex } from './timeline.ts'
import { Quote } from 'lucide-react'
import { type Run, phaseLabels } from '../../shared/model.ts'
import { useDevice } from '../../web/preferences.ts'
import { interpolate } from '../../web/locale.ts'

type Transcript = RefObject<HTMLDivElement | null>
const positions = new Map<string, { id: string; offset: number }>()

function turns(view: HTMLElement) {
  return Array.from(view.querySelectorAll<HTMLElement>('.turn[data-turn]'))
}

// Keep a visible turn and offset, not a pixel position relative to the entire transcript.
// This also works when a newer turn was added while this chat was closed.
export function useReadingPosition(
  thread: string,
  scroll: Transcript,
  sticky: RefObject<boolean>,
  target: boolean,
  loaded: boolean,
) {
  const { follow } = useDevice()
  useLayoutEffect(() => {
    const view = scroll.current
    // On a tab switch the destination mounts before its transcript arrives.
    // Do not consume or erase the anchor against the previous tab's run window.
    if (!view || !loaded) return
    const previous = positions.get(thread)
    if (previous && !target && follow !== 'always') {
      const anchor = turns(view).find((row) => row.dataset.turn === previous.id)
      if (anchor) {
        sticky.current = false
        view.scrollTop +=
          anchor.getBoundingClientRect().top - view.getBoundingClientRect().top - previous.offset
      }
    }
    return () => {
      if (!view.clientHeight) return
      positions.delete(thread)
      if (view.scrollHeight - view.clientHeight - view.scrollTop < 6) return
      const top = view.getBoundingClientRect().top
      const row = turns(view).find((item) => item.getBoundingClientRect().bottom > top)
      if (row) positions.set(thread, { id: row.dataset.turn!, offset: row.getBoundingClientRect().top - top })
      if (positions.size > 60) positions.delete(positions.keys().next().value!)
    }
  }, [thread, scroll, sticky, follow, loaded])
}

export function TurnMap({
  rows,
  scroll,
  jump,
}: {
  rows: Run[]
  scroll: Transcript
  jump: (row: HTMLElement) => void
}) {
  const [current, change] = useState(0)
  const [visible, show] = useState(false)
  useEffect(() => {
    const view = scroll.current
    const messages = view?.querySelector<HTMLElement>(':scope > .messages')
    if (!view || !messages || rows.length < 5) return
    let frame = 0
    const measure = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const children = messages.children
        const available = view.clientHeight > 0 && view.scrollHeight > view.clientHeight * 1.35
        show(available)
        if (!available) return
        if (view.scrollHeight - view.scrollTop - view.clientHeight < 6) {
          change(children.length - 1)
          return
        }
        // Use the reading edge: a jump aligns the chosen request at the top.
        const line = view.getBoundingClientRect().top + Math.min(48, view.clientHeight * 0.1)
        change(readingIndex(children.length, (i) => children[i].getBoundingClientRect().bottom > line))
      })
    }
    const resize = new ResizeObserver(measure)
    resize.observe(view)
    resize.observe(messages)
    view.addEventListener('scroll', measure)
    return () => {
      view.removeEventListener('scroll', measure)
      resize.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [rows.length, scroll])
  if (!visible || rows.length < 5) return null
  const markers = markerIndices(rows.length)
  const active = markers.findLast((i) => i <= current) ?? 0
  return (
    <nav
      className="turn-map"
      aria-label="메시지 위치"
      onKeyDown={(e) => {
        if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !(e.target instanceof HTMLButtonElement))
          return
        const next =
          e.key === 'Home'
            ? e.currentTarget.firstElementChild
            : e.key === 'End'
              ? e.currentTarget.lastElementChild
              : e.key === 'ArrowUp'
                ? e.target.previousElementSibling
                : e.key === 'ArrowDown'
                  ? e.target.nextElementSibling
                  : undefined
        if (next === undefined) return
        e.preventDefault()
        if (next instanceof HTMLButtonElement) next.focus({ preventScroll: true })
      }}
    >
      {markers.map((i) => {
        const row = rows[i]
        const label =
          interpolate('{number}번째 요청', { number: String(i + 1) }) +
          ' · ' +
          (row.title || row.prompt).slice(0, 80)
        return (
          <button
            key={row.id}
            type="button"
            className="plain"
            aria-label={label}
            title={label + ' · ' + phaseLabels[row.phase]}
            tabIndex={i === active ? 0 : -1}
            aria-current={i === active ? 'location' : undefined}
            onClick={() => {
              const element = scroll.current?.querySelector(':scope > .messages')?.children[i]
              if (element instanceof HTMLElement && element.dataset.turn === row.id) jump(element)
            }}
          />
        )
      })}
    </nav>
  )
}

export function QuoteSelection({ scroll, insert }: { scroll: Transcript; insert: (text: string) => void }) {
  const [quote, set] = useState('')
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    function selection() {
      if (button.current && button.current === document.activeElement) return
      const sel = document.getSelection()
      const view = scroll.current
      const inside = sel && !sel.isCollapsed && view?.contains(sel.anchorNode) && view.contains(sel.focusNode)
      set(inside ? sel.toString().trim() : '')
    }
    document.addEventListener('selectionchange', selection)
    return () => document.removeEventListener('selectionchange', selection)
  }, [scroll])
  if (!quote) return null
  return (
    <button
      type="button"
      ref={button}
      className="plain quote-selection orbit-enter"
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        insert(
          quote
            .split(/\r?\n/)
            .map((line) => '> ' + line)
            .join('\n') + '\n',
        )
        set('')
        document.getSelection()?.removeAllRanges()
      }}
    >
      <Quote size={14} /> 선택한 내용 인용
    </button>
  )
}
