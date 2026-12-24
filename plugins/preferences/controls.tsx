import { Dropdown } from '../../web/dropdown.tsx'
import { useState, type ReactNode } from 'react'
import { Check as CheckIcon, ChevronRight, Copy } from 'lucide-react'
import { useOrbit } from '../../web/ui.tsx'
import { configure, useDevice, type Device } from '../../web/preferences.ts'
import { defaults, type HostPolicy } from '../../shared/preferences.ts'

export function Group({
  title,
  description,
  action,
  flush = false,
  children,
}: {
  title?: ReactNode
  description?: ReactNode
  action?: ReactNode
  flush?: boolean
  children: ReactNode
}) {
  return (
    <section className="settings-group">
      {(title || description || action) && (
        <div className="settings-group-head">
          <div className="settings-group-titles">
            {title && <h2>{title}</h2>}
            {description && <p className="settings-group-desc">{description}</p>}
          </div>
          {action && <div className="settings-group-action">{action}</div>}
        </div>
      )}
      <div className={'settings-group-card' + (flush ? ' is-flush' : '')}>{children}</div>
    </section>
  )
}

export function Row({
  title,
  badge,
  hint,
  alignTop = false,
  children,
}: {
  title: ReactNode
  badge?: ReactNode
  hint?: ReactNode
  alignTop?: boolean
  children: ReactNode
}) {
  return (
    <div className={'option-row' + (alignTop ? ' align-top' : '')} data-settings-row="">
      <div className="option-label">
        <div className="option-title-line">
          <b>{title}</b>
          {badge}
        </div>
        {hint && <small>{hint}</small>}
      </div>
      <div className="option-control">{children}</div>
    </div>
  )
}

export function NavRow({
  icon,
  title,
  hint,
  summary,
  onClick,
}: {
  icon?: ReactNode
  title: ReactNode
  hint?: ReactNode
  summary?: ReactNode
  onClick: () => void
}) {
  return (
    <button type="button" className="plain settings-nav-row" data-settings-row="" onClick={onClick}>
      {icon && <span className="settings-row-tile">{icon}</span>}
      <span className="option-label">
        <b>{title}</b>
        {hint && <small>{hint}</small>}
      </span>
      {summary && <span className="settings-row-summary">{summary}</span>}
      <ChevronRight className="settings-row-chevron" />
    </button>
  )
}

export function Toggle({
  title,
  hint,
  value,
  change,
  disabled,
}: {
  title: string
  hint?: ReactNode
  value: boolean
  change: (v: boolean) => void
  disabled?: boolean
}) {
  return (
    <Row title={title} hint={hint}>
      <input
        type="checkbox"
        role="switch"
        aria-label={title}
        checked={value}
        disabled={disabled}
        onChange={(e) => change(e.target.checked)}
      />
    </Row>
  )
}

type Flag = { [K in keyof Device]: Device[K] extends boolean ? K : never }[keyof Device]
export function Check({ field, title, hint }: { field: Flag; title: string; hint?: string }) {
  const d = useDevice()
  return <Toggle title={title} hint={hint} value={d[field]} change={(v) => configure({ [field]: v })} />
}

export function Choice({
  title,
  hint,
  value,
  change,
  options,
  disabled,
}: {
  title: string
  hint?: ReactNode
  value: string | number
  change: (v: string) => void
  options: readonly (readonly [string | number, string])[]
  disabled?: boolean
}) {
  return (
    <Row title={title} hint={hint}>
      <Dropdown aria-label={title} disabled={disabled} value={value} onChange={(e) => change(e.target.value)}>
        {options.map(([v, label]) => (
          <option key={String(v)} value={v}>
            {label}
          </option>
        ))}
      </Dropdown>
    </Row>
  )
}

export function Segmented<T extends string>({
  title,
  hint,
  value,
  change,
  options,
  disabled,
}: {
  title: string
  hint?: ReactNode
  value: T
  change: (v: T) => void
  options: readonly (readonly [T, string])[]
  disabled?: boolean
}) {
  return (
    <Row title={title} hint={hint}>
      <div className="segment segment-sm" role="group" aria-label={title}>
        {options.map(([v, label]) => (
          <button
            key={v}
            type="button"
            disabled={disabled}
            aria-pressed={value === v}
            onClick={() => change(v)}
          >
            {label}
          </button>
        ))}
      </div>
    </Row>
  )
}

export function Range({
  title,
  hint,
  field,
  min,
  max,
  step = 1,
  unit = '',
}: {
  title: string
  hint?: ReactNode
  field: { [K in keyof Device]: Device[K] extends number ? K : never }[keyof Device]
  min: number
  max: number
  step?: number
  unit?: string
}) {
  const d = useDevice()
  return (
    <Row title={title} hint={hint}>
      <div className="option-range">
        <input
          aria-label={title}
          type="range"
          value={d[field]}
          min={min}
          max={max}
          step={step}
          onChange={(e) => configure({ [field]: Number(e.target.value) })}
        />
        <output>
          {unit === '%' ? Math.round(d[field] * 100) : d[field]}
          {unit}
        </output>
      </div>
    </Row>
  )
}

export function Disclosure({
  title,
  count,
  subtitle,
  defaultOpen = false,
  children,
}: {
  title: ReactNode
  count?: number
  subtitle?: ReactNode
  defaultOpen?: boolean
  children: ReactNode
}) {
  return (
    <details className="settings-disclosure" open={defaultOpen || undefined}>
      <summary>
        <ChevronRight className="disclosure-chevron" />
        <span className="disclosure-title">{title}</span>
        {typeof count === 'number' && <span className="count-pill">{count}</span>}
        {subtitle && <small className="disclosure-sub">{subtitle}</small>}
      </summary>
      <div className="disclosure-body">{children}</div>
    </details>
  )
}

export function CopyCommand({ command, label }: { command: string; label?: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      className="cmd-chip"
      aria-label={(label ?? command) + ' 명령어 복사'}
      title="클릭하여 터미널 명령 복사"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(command)
          setCopied(true)
          setTimeout(() => setCopied(false), 1800)
        } catch {}
      }}
    >
      <code>{command}</code>
      {copied ? <CheckIcon className="copied-icon" /> : <Copy />}
    </button>
  )
}

export function useHost() {
  const { state, busy, execute } = useOrbit()
  return {
    policy: state.policy ?? defaults,
    busy,
    save: (patch: Partial<HostPolicy>) => execute({ type: 'preferences.host', patch }),
  }
}
