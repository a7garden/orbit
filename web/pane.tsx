import { useEffect, useState, type ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { preference } from './device.tsx'

export function Pane({
  title,
  buttons,
  children,
  focus = 0,
}: {
  title: string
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
          className="plain pane-label"
          aria-expanded={expanded}
          onClick={() => {
            preference('pane:' + title, expanded ? 'closed' : 'open')
            set(!expanded)
          }}
        >
          {title}
          <ChevronRight />
        </button>
        {buttons}
      </div>
      <div className="pane-list" hidden={!expanded}>
        {children}
      </div>
    </section>
  )
}
