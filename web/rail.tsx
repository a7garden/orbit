import { useEffect, useRef, useState } from 'react'
import { active, phaseLabels, type View } from '../shared/model.ts'
import { Avatar, useOrbit } from './ui.tsx'
import { useDevice } from './preferences.ts'
import { sections } from '../shared/plugins.ts'
import { threadSignals } from '../shared/sidebar.ts'
import { webHost } from './host.ts'
function rows(state: View) {
  const signals = threadSignals(state)
  const latest = new Map((state.latest ?? state.runs).map((r) => [r.thread, r]))
  const running = new Set<string>(),
    approval = new Set<string>(),
    waiting = new Set<string>()
  for (const run of state.runs) {
    if (active(run.phase)) running.add(run.thread)
    if (run.phase === 'approval' || run.offers?.some((o) => o.status === 'pending')) approval.add(run.thread)
    if (run.phase === 'queued') waiting.add(run.thread)
  }
  return state.threads
    .filter((t) => !t.archived)
    .map((t) => {
      const last = latest.get(t.id)
      const status = running.has(t.id)
        ? '실행 중'
        : approval.has(t.id)
          ? '승인 대기'
          : t.paused
            ? '일시 정지'
            : waiting.has(t.id)
              ? '대기 중'
              : ''
      const bucket = status === '승인 대기' ? '대기 중' : status
      return {
        t,
        last,
        signal: signals.get(t.id) ?? '',
        status,
        bucket,
        done: !status && last?.phase === 'done',
      }
    })
}
export type Row = ReturnType<typeof rows>[number]
export function elapsed(at: number, now: number) {
  const minutes = Math.floor((now - at) / 60000)
  if (minutes < 1) return '지금'
  if (minutes < 60) return minutes + '분'
  if (minutes < 1440) return Math.floor(minutes / 60) + '시간'
  return Math.floor(minutes / 1440) + '일'
}
export function RailRow({ row, now, bot = false }: { row: Row; now: number; bot?: boolean }) {
  const { page, current, go } = useOrbit()
  const { t, last, status } = row
  const selected = page === 'thread' && current === t.id
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (selected && !bot) button.current?.scrollIntoView({ block: 'nearest' })
  }, [selected, bot])
  const detail =
    last?.title || last?.prompt || t.role || (t.kind === 'room' ? t.members?.length + '명' : '새 대화')
  const info =
    status ||
    (last && ['uncertain', 'failed', 'rejected'].includes(last.phase) ? phaseLabels[last.phase] : '')
  return (
    <button
      className={'nav rail-row ' + (bot ? 'bot-row' : 'thread-row')}
      title={t.name + ' · ' + detail}
      ref={button}
      aria-current={selected ? 'page' : undefined}
      onClick={() => go('thread', t.id)}
    >
      <Avatar thread={t} />
      <span className="rail-lines">
        <span className="rail-title">
          <b className="truncate">{t.name}</b>
          {bot && !!t.main && <span className="main-tag">메인</span>}
          {last && (
            <time title={new Date(last.created).toLocaleString('ko-KR')}>{elapsed(last.created, now)}</time>
          )}
          {status === '실행 중' && <span className="pulse" />}
          {status === '승인 대기' && <span className="dot-approval" />}
        </span>
        <span className="rail-detail truncate">
          {info && <strong>{info} · </strong>}
          {!bot && t.project ? t.project + ' · ' : ''}
          {detail}
        </span>
      </span>
    </button>
  )
}

export type SectionProps = { title: string; all: Row[]; now: number; focus: number }
export function RailLists({ focus }: { focus: number }) {
  const { state } = useOrbit()
  const [now, set] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => set(Date.now()), 60000)
    return () => clearInterval(timer)
  }, [])
  const { hidden } = useDevice()
  const all = rows(state).filter((r) => !r.t.project || !hidden['project:' + r.t.project])
  return (
    <div className="rail-lists">
      {sections
        .filter((s) => !hidden['section:' + s.id] || (focus && s.id === 'threads'))
        .map(({ id, title }) => {
          const SectionView = webHost.get('sidebar', id)
          return <SectionView key={id} title={title} all={all} now={now} focus={focus} />
        })}
    </div>
  )
}
