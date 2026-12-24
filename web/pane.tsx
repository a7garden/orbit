import { useEffect, useState, type ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { preference } from './device.tsx'

export function Pane({
  title,
  count,
  buttons,
  children,
  focus = 0,
}: {
  title: string
  count?: number
  buttons: ReactNode
  children: ReactNode
  focus?: number
}) {
  const [expanded, set] = useState(() => preference('pane:' + title) !== 'closed')
  useEffect(() => {
    if (focus) set(true)
  }, [focus])
  return (
    <section className="rail-pane" aria-label={title} data-expanded={expanded}>
      <div className="pane-heading">
        <button
          type="button"
          className="plain pane-label"
          aria-expanded={expanded}
          onClick={() => {
            preference('pane:' + title, expanded ? 'closed' : 'open')
            set(!expanded)
          }}
        >
          <ChevronRight />
          <span className="truncate">{title}</span>
          {!expanded && typeof count === 'number' && count > 0 && (
            <span className="pane-count">{count}</span>
          )}
        </button>
        <div className="pane-actions">{buttons}</div>
      </div>
      <div className="pane-collapse" data-open={expanded} inert={!expanded || undefined}>
        <div className="pane-collapse-inner">
          <div className="pane-list">{children}</div>
        </div>
      </div>
    </section>
  )
}
