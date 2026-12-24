import { useEffect, useId, useRef, useState } from 'react'
import { Cpu, Sparkle, X } from 'lucide-react'
import { providerUsage } from '../shared/usage.ts'
import { Icon, useOrbit } from './ui.tsx'

const brands = new Map([
  ['openai-codex', 'OpenAI Codex'],
  ['openai', 'OpenAI'],
  ['anthropic', 'Anthropic'],
  ['google', 'Google'],
  ['unknown', '기타 모델'],
])
function OpenAI({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      aria-hidden="true"
    >
      {[0, 60, 120, 180, 240, 300].map((deg) => (
        <path
          key={deg}
          transform={'rotate(' + deg + ' 12 12)'}
          d="M8.5 14V6.7a5.1 5.1 0 0 1 9.9-1.5L12 8.9"
        />
      ))}
    </svg>
  )
}
function Anthropic({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth="2.3"
      aria-hidden="true"
    >
      {Array.from({ length: 12 }, (_, i) => (
        <path
          key={i}
          transform={'rotate(' + 30 * i + ' 12 12)'}
          d={'M12 12L' + (i % 2 ? 11 : 13) + ' ' + (i % 3 ? 2 : 1)}
        />
      ))}
    </svg>
  )
}
function period(minutes: number) {
  return minutes % 1440 === 0
    ? minutes / 1440 + '일'
    : minutes % 60 === 0
      ? minutes / 60 + '시간'
      : minutes + '분'
}
function Segment({
  group,
  used,
  now,
}: {
  group: ReturnType<typeof providerUsage>[number]
  used: boolean
  now: number
}) {
  const { state } = useOrbit()
  const ref = useRef<HTMLDivElement>(null)
  const key = useId()
  const { id, windows, models, total } = group
  const name = brands.get(id) ?? id
  const Mark = id.startsWith('openai')
    ? OpenAI
    : id === 'anthropic'
      ? Anthropic
      : id.startsWith('google')
        ? Sparkle
        : Cpu
  const percent = (n: number) => Number((used ? n : 100 - n).toFixed(1))
  const limit = windows.length ? Math.max(...windows.map((w) => w.used)) : null
  const brief = limit === null ? total.toLocaleString('ko-KR', { notation: 'compact' }) : percent(limit) + '%'
  const label = limit === null ? '세션 토큰' : used ? '사용한 한도' : '남은 한도'
  return (
    <>
      <button
        className="plain provider-chip"
        popoverTarget={key}
        title={name + ' · ' + label + ' ' + brief}
        aria-label={name + ' 사용량 · ' + label + ' ' + brief}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect()
          const panel = ref.current!
          const zoom = Number(getComputedStyle(document.documentElement).zoom) || 1
          panel.style.left = Math.max(8, Math.min(rect.left / zoom, innerWidth / zoom - 448)) + 'px'
          panel.style.width = Math.min(440, innerWidth / zoom - 16) + 'px'
          panel.style.bottom = (innerHeight - rect.top) / zoom + 8 + 'px'
          panel.style.maxHeight = Math.max(80, rect.top / zoom - 16) + 'px'
        }}
      >
        <Mark size={13} aria-hidden />
        {Mark === Cpu && <span>{id.slice(0, 3)}</span>}
        {limit !== null && <meter min={0} max={100} value={percent(limit)} aria-label={label} />}
        {brief}
      </button>
      <div
        id={key}
        popover="auto"
        className="provider-panel"
        ref={ref}
        role="dialog"
        aria-label={name + ' 사용량'}
      >
        <header>
          <Mark size={16} />
          <b>
            {name}
            {state.mode === 'preview' ? ' · 예시' : ''}
          </b>
          <Icon label="사용량 닫기" onClick={() => ref.current?.hidePopover()}>
            <X />
          </Icon>
        </header>
        {windows.length > 0 && (
          <>
            <small>
              계정 · {label} · {new Date(state.quota!.at).toLocaleString('ko-KR')} 기준
            </small>
            {windows.map((w) => {
              const minutes = Math.ceil((w.resetAt - now) / 60000)
              return (
                <div className="quota-window" key={w.minutes}>
                  <span>{period(w.minutes)}</span>
                  <span className="quota-track">
                    <i style={{ width: percent(w.used) + '%' }} data-warn={w.used >= 90} />
                  </span>
                  <span>{percent(w.used)}%</span>
                  <time title={new Date(w.resetAt).toLocaleString('ko-KR')}>
                    {minutes >= 60 ? Math.floor(minutes / 60) + '시간 ' : ''}
                    {minutes % 60}분 후 갱신
                  </time>
                </div>
              )
            })}
          </>
        )}
        {models.length > 0 && (
          <>
            <small>세션 토큰 · 합계 {total.toLocaleString()}</small>
            {models.map((m) => (
              <div className="model-tokens" key={m.key}>
                <span className="truncate" title={m.name}>
                  {m.name.replace(id + '/', '')}
                </span>
                <span>
                  입력 {m.input.toLocaleString()} · 출력 {m.output.toLocaleString()}
                </span>
              </div>
            ))}
          </>
        )}
      </div>
    </>
  )
}
export function ProviderUsage({ used }: { used: boolean }) {
  const { state } = useOrbit()
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000)
    return () => clearInterval(timer)
  }, [])
  const groups = providerUsage(state, now)
  if (!groups.length) return null
  return (
    <div className="provider-strip">
      {groups.map((group) => (
        <Segment key={group.id} group={group} used={used} now={now} />
      ))}
    </div>
  )
}
