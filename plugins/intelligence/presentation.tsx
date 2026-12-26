import { useState } from 'react'
import { Check, ArrowDownWideNarrow, RotateCcw } from 'lucide-react'
import { VisualFrame, type Spec, type VisualViews } from '../../web/visual-host.tsx'
import { locale } from '../../web/locale.ts'

const number = (n: number) => n.toLocaleString(locale, { maximumFractionDigits: 4 })
function Chart({ spec: s }: { spec: Spec<'chart'> }) {
  const [index, select] = useState(0)
  const [sort, order] = useState(false)
  const max = Math.max(...s.points.map((p) => p.value), 0.00001)
  const points = sort ? [...s.points].sort((a, b) => b.value - a.value) : s.points
  const chosen = s.points[index]
  return (
    <VisualFrame title={s.title} selection={chosen.label + ' · ' + number(chosen.value) + s.unit}>
      <div className="visual-line">
        <strong>{chosen.label}</strong>
        <button type="button" className="visual-subtle" aria-pressed={sort} onClick={() => order(!sort)}>
          <ArrowDownWideNarrow />
          {sort ? '원래 순서' : '큰 값부터'}
        </button>
      </div>
      {points.map((p) => (
        <button
          type="button"
          className="visual-bar"
          key={s.points.indexOf(p)}
          aria-pressed={p === chosen}
          onClick={() => select(s.points.indexOf(p))}
        >
          <span>{p.label}</span>
          <i>
            <i style={{ width: (p.value / max) * 100 + '%' }} />
          </i>
          <b>
            {number(p.value)}
            {s.unit}
          </b>
        </button>
      ))}
    </VisualFrame>
  )
}
function Checklist({ spec: s }: { spec: Spec<'checklist'> }) {
  const [checked, toggle] = useState<number[]>([])
  const selection = s.items.filter((_, i) => checked.includes(i)).join(', ')
  return (
    <VisualFrame title={s.title} selection={selection}>
      <div className="visual-line">
        <progress aria-label={s.title} value={checked.length} max={s.items.length} />
        <span>
          {checked.length}/{s.items.length}
        </span>
        <button type="button" className="visual-subtle" disabled={!checked.length} onClick={() => toggle([])}>
          <RotateCcw />
          초기화
        </button>
      </div>
      {s.items.map((v, i) => (
        <label key={i} className="visual-choice">
          <input
            type="checkbox"
            checked={checked.includes(i)}
            onChange={() => toggle((old) => (old.includes(i) ? old.filter((j) => j !== i) : [...old, i]))}
          />
          {v}
        </label>
      ))}
    </VisualFrame>
  )
}
function Choice({ spec: s }: { spec: Spec<'choice'> }) {
  const [index, select] = useState(-1)
  return (
    <VisualFrame title={s.title} selection={s.items[index]}>
      {s.items.map((v, i) => (
        <button
          type="button"
          key={i}
          className="visual-choice"
          aria-pressed={index === i}
          onClick={() => select(index === i ? -1 : i)}
        >
          <span className="visual-index">{index === i ? <Check /> : i + 1}</span>
          {v}
        </button>
      ))}
    </VisualFrame>
  )
}
function Compare({ spec: s }: { spec: Spec<'compare'> }) {
  const [index, select] = useState(-1)
  return (
    <VisualFrame title={s.title} selection={s.options[index]?.label}>
      <div className="visual-options">
        {s.options.map((option, i) => (
          <button
            type="button"
            key={i}
            className="visual-option"
            aria-pressed={i === index}
            onClick={() => select(i === index ? -1 : i)}
          >
            <strong>{option.label}</strong>
            <span>{option.summary}</span>
            {i === index && <Check aria-hidden />}
          </button>
        ))}
      </div>
    </VisualFrame>
  )
}
function Estimate({ spec: s }: { spec: Spec<'estimate'> }) {
  const [count, setCount] = useState(1)
  return (
    <VisualFrame
      title={s.title}
      selection={s.quantity + ' ' + number(count) + ' · ' + number(count * s.price) + s.unit}
    >
      <div className="visual-line">
        <strong>
          {number(count * s.price)}
          {s.unit}
        </strong>
        <span>
          {s.quantity} {number(count)}
        </span>
      </div>
      <input
        className="visual-range"
        type="range"
        min="1"
        max={s.max}
        value={count}
        aria-label={s.quantity}
        onChange={(e) => setCount(Number(e.target.value))}
      />
      <span className="visual-caption">
        단가 {number(s.price)}
        {s.unit} × {number(count)}
      </span>
    </VisualFrame>
  )
}
export default {
  visual: {
    chart: Chart,
    checklist: Checklist,
    choice: Choice,
    compare: Compare,
    estimate: Estimate,
  } satisfies VisualViews,
}
