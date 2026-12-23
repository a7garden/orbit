import type { ReactNode } from 'react'
import { useOrbit } from '../../web/ui.tsx'
import { configure, useDevice, type Device } from '../../web/preferences.ts'
import { defaults, type HostPolicy } from '../../shared/preferences.ts'

export function Row({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="option-row">
      <div>
        <b>{title}</b>
        {hint && <small>{hint}</small>}
      </div>
      {children}
    </div>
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
      <select aria-label={title} disabled={disabled} value={value} onChange={(e) => change(e.target.value)}>
        {options.map(([v, label]) => (
          <option key={String(v)} value={v}>
            {label}
          </option>
        ))}
      </select>
    </Row>
  )
}
export function Range({
  title,
  field,
  min,
  max,
  step = 1,
  unit = '',
}: {
  title: string
  field: { [K in keyof Device]: Device[K] extends number ? K : never }[keyof Device]
  min: number
  max: number
  step?: number
  unit?: string
}) {
  const d = useDevice()
  return (
    <Row title={title}>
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
export function useHost() {
  const { state, busy, execute } = useOrbit()
  return {
    policy: state.policy ?? defaults,
    busy,
    save: (patch: Partial<HostPolicy>) => execute({ type: 'preferences.host', patch }),
  }
}
