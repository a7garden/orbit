import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronRight, Plus, Search, SlidersHorizontal, UsersRound } from 'lucide-react'
import { active, phaseLabels, type Thread, type View } from '../shared/model.ts'
import { roomMembers } from '../shared/rooms.ts'
import { Avatar, Icon, useOrbit } from './ui.tsx'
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

function rows(state: View) {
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
      return { t, last, status, bucket, done: !status && last?.phase === 'done' }
    })
}
type Row = ReturnType<typeof rows>[number]
function elapsed(at: number, now: number) {
  const minutes = Math.floor((now - at) / 60000)
  if (minutes < 1) return '지금'
  if (minutes < 60) return minutes + '분'
  if (minutes < 1440) return Math.floor(minutes / 60) + '시간'
  return Math.floor(minutes / 1440) + '일'
}
function RailRow({ row, now, bot = false }: { row: Row; now: number; bot?: boolean }) {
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

export function RailLists({ projects, focus }: { projects: ReactNode; focus: number }) {
  const { state } = useOrbit()
  const [now, set] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => set(Date.now()), 60000)
    return () => clearInterval(timer)
  }, [])
  const all = rows(state)
  return (
    <div className="rail-lists">
      <Bots all={all} now={now} />
      {projects}
      <ThreadPane all={all} now={now} focus={focus} />
    </div>
  )
}
function Bots({ all, now }: { all: Row[]; now: number }) {
  const { edit } = useOrbit()
  const [query, set] = useState<string | null>(null)
  const bots = all.filter(
    ({ t }) => t.kind !== 'project' && t.name.toLowerCase().includes(query?.trim().toLowerCase() ?? ''),
  )
  return (
    <Pane
      title="봇"
      focus={Number(query !== null)}
      buttons={
        <>
          <Icon label="봇 검색" aria-pressed={query !== null} onClick={() => set(query === null ? '' : null)}>
            <Search />
          </Icon>
          <Icon label="새 단체방" onClick={() => edit({ kind: 'room' })}>
            <UsersRound />
          </Icon>
          <Icon label="봇 추가" onClick={() => edit({ kind: 'staff' })}>
            <Plus />
          </Icon>
        </>
      }
    >
      {query !== null && (
        <input
          autoFocus
          type="search"
          placeholder="봇 또는 단체방"
          aria-label="봇 이름 검색"
          value={query}
          onChange={(e) => set(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation()
              set(null)
            }
          }}
        />
      )}
      {bots.map((row) => (
        <RailRow key={row.t.id} row={row} now={now} bot />
      ))}
      {!bots.length && (
        <p className="rail-empty">{query ? '검색 결과가 없습니다.' : '봇을 추가해 주세요.'}</p>
      )}
    </Pane>
  )
}

const filters = ['전체', '실행 중', '대기 중', '단체방', '세션']
function ThreadPane({ all, now, focus }: { all: Row[]; now: number; focus: number }) {
  const { state, edit, current, page } = useOrbit()
  const [filter, choose] = useState('전체')
  const [query, set] = useState('')
  const [options, show] = useState(false)
  const [completed, expand] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (focus) {
      show(true)
      choose('전체')
      set('')
    }
  }, [focus])
  useEffect(() => {
    if (options) {
      const frame = requestAnimationFrame(() => input.current?.focus())
      return () => cancelAnimationFrame(frame)
    }
  }, [focus, options])
  const q = query.trim().toLowerCase()
  function matches(t: Thread) {
    return (
      !q ||
      [t.name, t.project, ...roomMembers(t, state.threads).map((b) => b.name)]
        .join(' ')
        .toLowerCase()
        .includes(q)
    )
  }
  const visible = all
    .filter(({ t, last, bucket }) => {
      if (!last && t.kind === 'staff' && !q && !bucket && !(page === 'thread' && current === t.id))
        return false
      return (
        (filter === '전체' ||
          bucket === filter ||
          (filter === '세션' && t.kind === 'project') ||
          (filter === '단체방' && t.kind === 'room')) &&
        matches(t)
      )
    })
    .sort(
      (a, b) =>
        Number(b.status === '실행 중') - Number(a.status === '실행 중') ||
        Number(b.status === '승인 대기') - Number(a.status === '승인 대기') ||
        (b.last?.created ?? 0) - (a.last?.created ?? 0),
    )
  const done = visible.filter(
    (r) => r.done && filter === '전체' && !q && !(page === 'thread' && current === r.t.id),
  )
  const finished = new Set(done)
  const render = (row: Row) => <RailRow key={row.t.id} row={row} now={now} />
  return (
    <Pane
      title="스레드"
      focus={focus + Number(options)}
      buttons={
        <>
          <Icon
            label="스레드 검색 및 필터"
            aria-pressed={options}
            onClick={() => {
              show(!options)
              set('')
              choose('전체')
            }}
          >
            <SlidersHorizontal />
          </Icon>
          <Icon label="새 세션" onClick={() => edit({ kind: 'session' })}>
            <Plus />
          </Icon>
        </>
      }
    >
      {options && (
        <div className="rail-filters">
          <input
            ref={input}
            type="search"
            aria-label="스레드 검색"
            placeholder="대화, 프로젝트, 참여 봇"
            value={query}
            onChange={(e) => set(e.target.value)}
          />
          <select aria-label="스레드 필터" value={filter} onChange={(e) => choose(e.target.value)}>
            {filters.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </div>
      )}
      {visible.filter((row) => !finished.has(row)).map(render)}
      {!visible.length && (
        <p className="rail-empty">
          {q || filter !== '전체' ? '일치하는 스레드가 없습니다.' : '새 세션을 열거나 봇에게 요청해 보세요.'}
        </p>
      )}
      {!!done.length && (
        <>
          <button className="plain rail-done" aria-expanded={completed} onClick={() => expand(!completed)}>
            완료 {done.length}
            <ChevronRight />
          </button>
          {completed && done.map(render)}
        </>
      )}
    </Pane>
  )
}
