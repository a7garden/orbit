import { useState } from 'react'
import { Plus, MessagesSquare, Search, ArrowUpRight, Check, X, Pencil } from 'lucide-react'
import { active, type BotOffer, type Run } from '../shared/model.ts'
import { Avatar, Time, useOrbit, Icon } from './ui.tsx'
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
  const pending = new Set(state.runs.filter(waiting).map((r) => r.thread))
  const threads = state.threads
    .filter((t) => !t.archived)
    .map((t) => ({
      t,
      r: recent.get(t.id),
      status: running.has(t.id) ? '실행 중' : pending.has(t.id) ? '대기 중' : t.paused ? '일시 정지' : '유휴',
    }))
    .filter(({ t }) => (t.name + ' ' + (t.project ?? '')).toLowerCase().includes(query.trim().toLowerCase()))
    .sort(
      (a, b) =>
        Number(running.has(b.t.id)) - Number(running.has(a.t.id)) ||
        (b.r?.created ?? 0) - (a.r?.created ?? 0),
    )
  return (
    <article className="page thread-page">
      <div className="subhead">
        <h1>스레드</h1>
        <button className="primary" onClick={() => edit({ kind: 'session' })}>
          <Plus />새 세션
        </button>
      </div>
      <div className="thread-filter">
        <div className="segment">
          {['전체', '실행 중', '대기 중', '세션'].map((key) => (
            <button key={key} aria-pressed={filter === key} onClick={() => show(key)}>
              {key}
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
      <div className="thread-rows">
        {threads
          .filter(
            ({ t, status }) =>
              filter === '전체' || filter === status || (filter === '세션' && t.kind === 'project'),
          )
          .map(({ t, r, status }) => (
            <button key={t.id} className="link-row" onClick={() => go('thread', t.id)}>
              {t.kind === 'project' && !t.project ? <MessagesSquare /> : <Avatar thread={t} />}
              <span className="row-text">
                <b>{t.name}</b>
                <small>
                  {t.main ? '메인 봇' : (t.project ?? (t.kind === 'staff' ? '봇' : '개인 세션'))} ·{' '}
                  {r?.prompt || t.role || '새 대화'}
                </small>
              </span>
              {r && <Time at={r.created} />}
              <small className={'thread-phase' + (running.has(t.id) ? ' live' : '')}>{status}</small>
            </button>
          ))}
      </div>
      <p className="thread-none hint">조건에 맞는 스레드가 없습니다.</p>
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
        내 봇{' '}
        <Icon label="하위 봇 추가" onClick={() => edit({ kind: 'staff' })}>
          <Plus />
        </Icon>
      </h3>
      {bots.map((t) => (
        <button key={t.id} className="plain detail-row" onClick={() => go('thread', t.id)}>
          <Avatar thread={t} />
          <span className="truncate">{t.name}</span>
          <small>{t.project ?? '전용 폴더'}</small>
        </button>
      ))}
      {!bots.length && <small>대화에서 필요한 역할을 설명하면 봇 제안을 받을 수 있습니다.</small>}
    </section>
  )
}
