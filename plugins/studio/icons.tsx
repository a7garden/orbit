import { useId } from 'react'
import { symbols } from './contract.ts'

const palette = [
  ['#61abff', '#2455d4'],
  ['#50d9a3', '#03875d'],
  ['#be97ff', '#673abe'],
  ['#ff9965', '#df4443'],
  ['#6cdbfa', '#0076ac'],
  ['#ff908f', '#d73859'],
  ['#ffda5a', '#ed9020'],
  ['#739dff', '#4838c2'],
  ['#52ddb9', '#038590'],
  ['#fd99d4', '#9f3683'],
  ['#ad9afc', '#6a48c5'],
  ['#ffbf67', '#d85724'],
]
const art = [
  <g>
    <rect x="11" y="12" width="12" height="32" rx="4" />
    <rect x="26" y="12" width="12" height="21" rx="4" opacity=".8" />
    <rect x="41" y="12" width="12" height="40" rx="4" opacity=".62" />
  </g>,
  <g>
    <path d="M35 20a20 15 0 1 1 8 28l6 7-15-6" opacity=".55" />
    <path d="M9 27a21 17 0 1 1 16 17l-12 6 3-10Q9 36 9 27Z" />
    <path d="M19 24h21M19 31h13" stroke="var(--tone)" strokeWidth="4" strokeLinecap="round" />
  </g>,
  <g fill="none" stroke="white" strokeLinecap="round">
    <circle cx="32" cy="32" r="21" opacity=".53" strokeWidth="5" />
    <path d="M32 11a21 21 0 0 1 21 21M32 20v13l10 6" strokeWidth="5" />
  </g>,
  <g transform="rotate(9 32 32)">
    <rect x="15" y="10" width="34" height="44" rx="6" />
    <path
      d="M23 21h17m-17 6h9m-9 11 6 5 12-12"
      fill="none"
      stroke="var(--tone)"
      strokeWidth="4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </g>,
  <g>
    <path opacity=".45" d="M9 44 24 28l10 7 21-20v36H9Z" />
    <path
      d="M10 42 24 27l11 7 18-18"
      fill="none"
      stroke="white"
      strokeWidth="5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </g>,
  <g>
    <rect x="11" y="14" width="42" height="39" rx="7" />
    <path
      d="M11 24h42M21 11v7m21-7v7M21 34h3m7 0h3m7 0h2M21 43h3m7 0h3"
      stroke="var(--tone)"
      strokeWidth="4"
      strokeLinecap="round"
    />
  </g>,
  <g>
    <path d="M12 12h40v29L40 53H12Z" />
    <path
      d="M40 53V41h12M20 22h24M20 30h17"
      fill="none"
      stroke="var(--tone)"
      strokeWidth="3"
      strokeLinecap="round"
    />
  </g>,
  <g>
    <circle cx="32" cy="32" r="14" />
    <ellipse
      transform="rotate(-31 32 32)"
      cx="32"
      cy="32"
      rx="27"
      ry="10"
      fill="none"
      stroke="white"
      strokeWidth="3"
    />
    <circle cx="49" cy="16" r="4" />
  </g>,
  <g>
    <circle cx="43" cy="20" r="7" />
    <path d="m7 46 17-24 18 29H10Z" />
    <path d="m26 51 17-19 14 19Z" opacity=".63" />
  </g>,
  <g>
    <path d="m8 38 24 12 24-12v6L32 56 8 44Z" opacity=".5" />
    <path d="m8 28 24 12 24-12v6L32 46 8 34Z" opacity=".75" />
    <path d="M8 21 32 9l24 12-24 12Z" />
  </g>,
  <g>
    <path d="M29 8q2 21 21 23-19 2-21 24Q26 33 7 31 26 29 29 8Z" />
    <path d="M49 7q1 9 9 10-8 1-9 10-1-9-9-10 8-1 9-10Z" />
  </g>,
  <g>
    <path d="M11 20 32 9l21 11-21 11Z" />
    <path d="m11 24 19 10v21L11 44Z" opacity=".62" />
    <path d="m53 24-19 10v21l19-11Z" opacity=".84" />
  </g>,
]
export function symbolFor(key: string) {
  const fixed = symbols.indexOf(key as (typeof symbols)[number])
  if (fixed >= 0) return fixed
  return [...key].reduce((n, c) => (31 * n + c.charCodeAt(0)) >>> 0, 7) % symbols.length
}
export function AppIcon({ icon }: { icon: string }) {
  const id = useId().replace(/:/g, '')
  const n = symbolFor(icon),
    [from, to] = palette[n]
  return (
    <svg aria-hidden className="app-art" viewBox="0 0 64 64" style={{ '--tone': to } as React.CSSProperties}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2=".35" y2="1">
          <stop stopColor={from} />
          <stop offset="1" stopColor={to} />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="62" height="62" rx="15" fill={'url(#' + id + ')'} stroke="#ffffff36" />
      <g fill="white">{art[n]}</g>
    </svg>
  )
}
