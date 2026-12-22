import { useState } from 'react'
import { ArrowUpRight, Check } from 'lucide-react'
import type { Widget } from '../shared/intelligence.ts'

const number = (n: number) => n.toLocaleString('ko-KR', { maximumFractionDigits: 4 })
export function Interactive({ spec: s }: { spec: Widget }) {
  const [index, select] = useState(0)
  const [checked, toggle] = useState<number[]>([])
  const [count, setCount] = useState(1)
  const [sort, order] = useState(false)
  function respond(value: string) {
    window.dispatchEvent(new CustomEvent('orbit-answer', { detail: s.title + ': ' + value }))
  }
  function body() {
    switch (s.type) {
      case 'chart': {
        const max = Math.max(...s.points.map((p) => p.value), 0.00001)
        const points = sort ? [...s.points].sort((a, b) => b.value - a.value) : s.points
        const chosen = s.points[index] ?? s.points[0]
        return (
          <>
            <div className="widget-line">
              <strong>
                {chosen.label} · {number(chosen.value)}
                {s.unit}
              </strong>
              <button className="plain" onClick={() => order(!sort)}>
                {sort ? '원래 순서' : '큰 값부터'}
              </button>
            </div>
            {points.map((p) => (
              <button
                className="chart-bar plain"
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
          </>
        )
      }
      case 'checklist':
        return (
          <>
            <div className="widget-line">
              <progress value={checked.length} max={s.items.length} />
              <small>
                {checked.length} / {s.items.length}
              </small>
              <button className="plain" onClick={() => toggle([])}>
                초기화
              </button>
            </div>
            {s.items.map((v, i) => (
              <label key={i}>
                <input
                  type="checkbox"
                  checked={checked.includes(i)}
                  onChange={() =>
                    toggle(checked.includes(i) ? checked.filter((j) => j !== i) : [...checked, i])
                  }
                />
                {v}
              </label>
            ))}
          </>
        )
      case 'choice':
        return (
          <>
            {s.items.map((v, i) => (
              <button
                className="plain choice-row"
                key={i}
                onClick={() => {
                  select(i + 1)
                  respond(v)
                }}
              >
                {v}
                {index === i + 1 ? <Check /> : <ArrowUpRight />}
              </button>
            ))}
            <small>선택하면 입력창에 추가됩니다. 전송 전에 수정할 수 있습니다.</small>
          </>
        )
      case 'compare':
        return (
          <>
            <div className="widget-tabs">
              {s.options.map((o, i) => (
                <button className="plain" key={i} aria-pressed={i === index} onClick={() => select(i)}>
                  {o.label}
                </button>
              ))}
            </div>
            <p>{s.options[index].summary}</p>
          </>
        )
      case 'estimate':
        return (
          <>
            <div className="widget-line">
              <strong>
                {number(count * s.price)}
                {s.unit}
              </strong>
              <span>
                {s.quantity} {number(count)}
              </span>
            </div>
            <input
              type="range"
              min="1"
              max={s.max}
              value={count}
              aria-label={s.quantity}
              onChange={(e) => setCount(Number(e.target.value))}
            />
            <small>
              단가 {number(s.price)}
              {s.unit} × {number(count)}
            </small>
          </>
        )
    }
  }
  return (
    <section className="widget" aria-label={s.title}>
      <h3>{s.title}</h3>
      {body()}
    </section>
  )
}
