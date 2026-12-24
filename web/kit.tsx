import type { ReactNode } from 'react'
import type { Tone } from '../shared/ui.ts'

export function Status({
  children,
  tone = 'neutral',
  busy = false,
  live = false,
}: {
  children: ReactNode
  tone?: Tone
  busy?: boolean
  live?: boolean
}) {
  return (
    <span
      className="orbit-ui orbit-status"
      role={live ? 'status' : undefined}
      data-tone={tone}
      data-busy={busy || undefined}
    >
      {children}
    </span>
  )
}

export function Notice({ children, tone = 'info' }: { children: ReactNode; tone?: Tone }) {
  return (
    <div className="orbit-ui orbit-notice orbit-enter" role="status" data-tone={tone}>
      {children}
    </div>
  )
}

export function Progress({ label, value, total }: { label: string; value: number; total: number }) {
  const count = value + ' / ' + total
  return (
    <div className="orbit-ui orbit-meter" data-tone={total && value === total ? 'success' : 'info'}>
      {label}
      <span>{count}</span>
      <progress aria-label={label} aria-valuetext={count} value={value} max={total || 1} />
    </div>
  )
}

export function Disclosure({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <details className="orbit-ui orbit-disclosure">
      <summary>{label}</summary>
      <div>{children}</div>
    </details>
  )
}
