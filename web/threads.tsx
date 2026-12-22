import { useState } from 'react'
import { Plus, MessagesSquare, Search, ArrowUpRight, Check, X, Pencil } from 'lucide-react'
import { active, type BotOffer, type Run } from '../shared/model.ts'
import { roleOf, Avatar, Empty, Time, useOrbit, Icon } from './ui.tsx'
import { roomMembers } from '../shared/rooms.ts'
import { Mark } from './marks.tsx'

function waiting(r: Run) {
  return r.phase === 'queued' || r.phase === 'approval' || r.offers?.some((o) => o.status === 'pending')
}
export function Threads() {
  const { state, edit, go, earlier } = useOrbit()
  const [filter, show] = useState('전체')
  const [query, search] = useState('')
  const recent = new Map(state.runs.map((r) => [r.thread, r]))
  const running = new Set(state.runs.filter((r) => active(r.phase)).map((r) => r.thread))
  const approving = new Set(state.runs.filter((r) => r.phase === 'approval').map((r) => r.thread))
  const pending = new Set(state.runs.filter(waiting).map((r) => r.thread))
  const allThreads = state.threads
    .filter((t) => !t.archived)
    .map((t) => ({
      t,
      r: recent.get(t.id),
      status: running.has(t.id)
        ? '실행 중'
        : approving.has(t.id)
          ? '승인 대기'
          : pending.has(t.id)
            ? '대기 중'
            : t.paused
              ? '일시 정지'
              : '',
      bucket: running.has(t.id) ? '실행 중' : pending.has(t.id) ? '대기 중' : '',
    }))
    .sort(
      (a, b) =>
        Number(running.has(b.t.id)) - Number(running.has(a.t.id)) ||
        Number(approving.has(b.t.id)) - Number(approving.has(a.t.id)) ||
        (b.r?.created ?? 0) - (a.r?.created ?? 0),
    )
  const counts: Record<string, number> = {
    전체: allThreads.length,
    '실행 중': allThreads.filter((x) => x.bucket === '실행 중').length,
    '대기 중': allThreads.filter((x) => x.bucket === '대기 중').length,
    세션: allThreads.filter((x) => x.t.kind === 'project').length,
    단체방: allThreads.filter((x) => x.t.kind === 'room').length,
  }
  const q = query.trim().toLowerCase()
  const shown = allThreads.filter(({ t, bucket }) => {
    const matchTab =
      filter === '전체' ||
      filter === bucket ||
      (filter === '세션' && t.kind === 'project') ||
      (filter === '단체방' && t.kind === 'room')
    if (!matchTab) return false
    if (!q) return true
    return (
      t.name +
      ' ' +
      (t.project ?? '') +
      ' ' +
      roomMembers(t, state.threads)
        .map((b) => b.name)
        .join(' ')
    )
      .toLowerCase()
      .includes(q)
  })
  return (
    <article className="page thread-page">
      <div className="subhead">
        <h1>스레드</h1>
        <button onClick={() => edit({ kind: 'room' })}>
          <MessagesSquare />
          단체방
        </button>
        <button className="primary" onClick={() => edit({ kind: 'session' })}>
          <Plus />새 세션
        </button>
      </div>
      <div className="thread-filter">
        <div className="segment">
          {['전체', '실행 중', '대기 중', '단체방', '세션'].map((key) => (
            <button key={key} aria-pressed={filter === key} onClick={() => show(key)}>
              {key}
              <span className="seg-count">{counts[key]}</span>
            </button>
          ))}
        </div>
        <label>
          <Search />
          <input
            aria-label="스레드 검색"
            placeholder="이름 또는 프로젝트"
            type="search"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
      </div>
      {shown.length > 0 ? (
        <div className="thread-rows">
          {shown.map(({ t, r, status }) => (
            <button key={t.id} className="link-row" onClick={() => go('thread', t.id)}>
              {t.kind === 'project' && !t.project ? <MessagesSquare /> : <Avatar thread={t} />}
              <span className="row-text">
                <b>{t.name}</b>
                <small>
                  {t.kind === 'room' ? '단체방 ' + t.members?.length : (t.project ?? roleOf(t))} ·{' '}
                  {r?.prompt || t.role || '새 대화'}
                </small>
              </span>
              {r && <Time at={r.created} />}
              {status && (
                <small
                  className={
                    'thread-phase' + (running.has(t.id) ? ' live' : approving.has(t.id) ? ' urgent' : '')
                  }
                >
                  {running.has(t.id) && <span className="pulse" aria-hidden />}
                  {approving.has(t.id) && <span className="dot-approval" aria-hidden />}
                  {status}
                </small>
              )}
            </button>
          ))}
        </div>
      ) : (
        <Empty
          icon={<MessagesSquare />}
          title={q ? '일치하는 스레드가 없습니다' : '해당 상태의 스레드가 없습니다'}
        >
          {q || filter !== '전체' ? (
            <button
              className="plain"
              onClick={() => {
                search('')
                show('전체')
              }}
            >
              필터 초기화
            </button>
          ) : (
            <button className="primary" onClick={() => edit({ kind: 'session' })}>
              <Plus />새 세션 시작
            </button>
          )}
        </Empty>
      )}
      {state.earlier && (
        <button className="plain" onClick={earlier}>
          이전 작업 더 보기
        </button>
      )}
    </article>
  )
}

export function OfferCard({ offer: o }: { offer: BotOffer }) {
  const { state, busy, execute, edit, go } = useOrbit()
  const created = state.threads.find((t) => t.id === o.bot)
  const name = created?.name ?? o.name
  const project = created ? created.project : o.project
  const pending = o.status === 'pending'
  const duplicate = pending && state.threads.some((t) => t.kind === 'staff' && t.name === name)
  return (
    <section className={'offer' + (pending ? '' : ' resolved')} aria-label={name + ' 봇 제안'}>
      <div className="offer-head">
        <Mark value={created ? created.icon : o.icon} seed={name} />
        <div>
          <b>{name}</b>
          <small>{project ?? '봇 전용 폴더'}</small>
        </div>
        {pending ? (
          <span>봇 제안</span>
        ) : created ? (
          <button className="plain" onClick={() => go('thread', created.id)}>
            <Check />
            생성됨
            <ArrowUpRight />
          </button>
        ) : (
          <small>거절됨</small>
        )}
      </div>
      {pending && (
        <>
          <p className="copy">{o.role}</p>
          {duplicate && <small>이미 같은 이름의 봇이 있습니다. 이름을 수정하세요.</small>}
          <div className="offer-actions">
            <button
              className="plain"
              disabled={busy}
              onClick={() => void execute({ type: 'offer.dismiss', id: o.id })}
            >
              <X />
              거절
            </button>
            <button disabled={busy} onClick={() => edit({ kind: 'staff', offer: o })}>
              <Pencil />
              수정
            </button>
            <button
              disabled={busy || duplicate}
              className="primary"
              onClick={() => void execute({ type: 'offer.accept', id: o.id })}
            >
              <Plus />봇 만들기
            </button>
          </div>
        </>
      )}
    </section>
  )
}

export function Team() {
  const { state, go, edit } = useOrbit()
  const bots = state.threads.filter((t) => t.kind === 'staff' && !t.main && !t.archived)
  return (
    <section>
      <h3>
        하위 봇 {bots.length > 0 && <span className="count-pill">{bots.length}</span>}
        <Icon label="하위 봇 추가" onClick={() => edit({ kind: 'staff' })}>
          <Plus />
        </Icon>
      </h3>
      {bots.length > 0 ? (
        <div className="crew-chips">
          {bots.map((t) => {
            const isRunning = state.runs.some((r) => r.thread === t.id && active(r.phase))
            const isWaiting = state.runs.some((r) => r.thread === t.id && r.phase === 'approval')
            return (
              <button
                key={t.id}
                className="crew-chip"
                title={t.project ? t.name + ' · ' + t.project : t.name}
                onClick={() => go('thread', t.id)}
              >
                <Avatar thread={t} />
                <span className="truncate">{t.name}</span>
                {isRunning ? (
                  <span className="pulse" aria-label="실행 중" />
                ) : isWaiting ? (
                  <span className="dot-approval" aria-label="승인 대기" />
                ) : null}
              </button>
            )
          })}
        </div>
      ) : (
        <small>대화에서 역할을 설명하면 전담 봇 제안을 받을 수 있습니다.</small>
      )}
    </section>
  )
}
