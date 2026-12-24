import { useEffect, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { ChevronRight } from 'lucide-react'
import { preference } from './device.tsx'

export function Pane({
  id,
  title,
  count,
  buttons,
  children,
  preview,
  compact = false,
  attention = 0,
  working = 0,
  focus = 0,
}: {
  id: 'bots' | 'projects' | 'threads'
  title: string
  count?: number
  buttons: ReactNode
  children: ReactNode
  preview?: ReactNode
  compact?: boolean
  attention?: number
  working?: number
  focus?: number
}) {
  const [expanded, set] = useState(
    () =>
      (preference('pane:' + id) ??
        preference('pane:' + title) ??
        (id === 'threads' ? preference('pane:' + '스레드') : null)) !== 'closed',
  )
  useEffect(() => {
    if (focus) set(true)
  }, [focus])
  const showingPreview = !expanded && !!preview
  const label = title + (expanded ? ' 축소' : ' 펼치기')
  return (
    <section className="rail-pane" aria-label={title} data-expanded={expanded}>
      <div className="pane-heading" data-preview={showingPreview}>
        <button
          type="button"
          className="plain pane-label"
          aria-label={[
            label,
            !expanded && attention && '확인 필요 ' + attention,
            !expanded && working && '실행 중 ' + working,
          ]
            .filter(Boolean)
            .join(', ')}
          data-tip={label}
          data-compact={compact}
          aria-expanded={expanded}
          onClick={(event) => {
            if (event.detail) event.currentTarget.blur()
            const root = event.currentTarget.closest('.rail-lists') as
              (HTMLElement & { startViewTransition?: (callback: () => void) => unknown }) | null
            const toggle = () => {
              preference('pane:' + id, expanded ? 'closed' : 'open')
              set(!expanded)
            }
            if (
              root?.startViewTransition &&
              !root.closest('.less-motion') &&
              !matchMedia('(prefers-reduced-motion: reduce)').matches
            )
              root.startViewTransition(() => flushSync(toggle))
            else toggle()
          }}
        >
          <span className="truncate">{title}</span>
          <span className="fold-mark">
            <ChevronRight />
          </span>
          {!showingPreview && !expanded && attention > 0 && (
            <span className="fold-attention" aria-label={'확인 필요 ' + attention}>
              {attention}
            </span>
          )}
          {!showingPreview && !expanded && working > 0 && (
            <span className="pulse" aria-label={'실행 중 ' + working} />
          )}
          {!showingPreview && !expanded && typeof count === 'number' && count > 0 && (
            <span className="pane-count">{count}</span>
          )}
        </button>
        {showingPreview ? preview : <div className="pane-actions">{buttons}</div>}
      </div>
      <div className="pane-collapse" data-open={expanded} inert={!expanded || undefined}>
        <div className="pane-collapse-inner">
          <div className="pane-list">{children}</div>
        </div>
      </div>
    </section>
  )
}
