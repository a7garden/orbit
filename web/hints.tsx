import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { watchHints, type Hint } from './hint-intent.ts'
import { createPortal } from 'react-dom'
import { engineNames, forThread } from '../shared/preferences.ts'
import { text } from './locale.ts'
import { tabStatuses } from '../shared/sidebar.ts'
import { Avatar, useOrbit } from './ui.tsx'

// One delayed hint for the whole window, including controls inside native dialogs.
export function Hints() {
  const { state, page, current, tool, sheet } = useOrbit()
  const [hint, set] = useState<Hint>()
  const box = useRef<HTMLDivElement>(null)
  const thread = hint?.thread ? state.threads.find((t) => t.id === hint.thread) : undefined
  const last = thread ? state.latest?.find((r) => r.thread === thread.id) : undefined
  const status = thread && (thread.paused ? '일시 정지' : (tabStatuses(state).get(thread.id) ?? '유휴 상태'))
  useEffect(() => watchHints(set), [page, current, tool, sheet])
  useLayoutEffect(() => {
    const el = box.current
    if (!el || !hint?.anchor.isConnected) return
    const { anchor } = hint
    el.showPopover()
    const boxRect = el.getBoundingClientRect(),
      a = anchor.getBoundingClientRect()
    const side =
      !!anchor.closest('.navigation-shell,.activity-bar') && a.right + boxRect.width + 14 < innerWidth
    const position = side ? 'right' : a.bottom + boxRect.height + 14 < innerHeight ? 'bottom' : 'top'
    const cx = a.left + a.width / 2,
      cy = a.top + a.height / 2
    const left = Math.max(
      6,
      Math.min(innerWidth - boxRect.width - 6, side ? a.right + 9 : cx - boxRect.width / 2),
    )
    const top = Math.max(
      6,
      Math.min(
        innerHeight - boxRect.height - 6,
        side ? cy - boxRect.height / 2 : position === 'bottom' ? a.bottom + 9 : a.top - boxRect.height - 9,
      ),
    )
    const scale = Number(document.documentElement.style.zoom) || 1
    el.dataset.side = position
    el.style.left = left / scale + 'px'
    el.style.top = top / scale + 'px'
    el.style.setProperty('--point', (side ? cy - top : cx - left) / scale + 'px')
    const old = anchor.getAttribute('aria-describedby')
    anchor.setAttribute('aria-describedby', [old, el.id].filter(Boolean).join(' '))
    return () => {
      if (old) anchor.setAttribute('aria-describedby', old)
      else anchor.removeAttribute('aria-describedby')
    }
  }, [hint, status, last?.prompt])
  if (!hint?.anchor.isConnected) return null
  return createPortal(
    <div
      id="orbit-hint"
      role="tooltip"
      popover="manual"
      ref={box}
      className={thread ? 'hover-card' : 'short-tip'}
    >
      {thread ? (
        <>
          <div className="hint-heading">
            <Avatar thread={thread} />
            <div>
              <strong className="truncate">{thread.name}</strong>
              <small>
                <i className="tab-state" data-status={status} />
                {status && text(status)}
                {thread.kind !== 'room' && ' · ' + engineNames[forThread(state, thread).engine]}
              </small>
            </div>
          </div>
          {(last || thread.role) && <p>{last ? last.title || last.prompt : thread.role}</p>}
        </>
      ) : (
        hint.label
      )}
    </div>,
    hint.anchor.closest('dialog') ?? document.body,
  )
}
