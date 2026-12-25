import { useEffect, useState } from 'react'
import {
  ArrowRight,
  Check,
  CheckCheck,
  CircleCheck,
  History,
  Plus,
  Search,
  ShieldCheck,
  Square,
  TriangleAlert,
} from 'lucide-react'
import { active, pending, phaseLabels, formatKST, type Run } from '../../shared/model.ts'
import { botLabel, botRole } from '../../web/builtin-labels.ts'
import { transcriptExcerpt } from '../../shared/transcript.ts'
import { taskPreview } from '../../shared/tasks.ts'
import { Reply } from '../../web/reply.tsx'
import { OfferCard } from '../bots/team.tsx'
import { Directions } from '../threads/steering.tsx'
import { RunImages } from '../../web/message-images.tsx'
import { Avatar, Dialog, Empty, Icon, Review, Time, useOrbit } from '../../web/ui.tsx'

export function Phase({ run: r }: { run: Run }) {
  return (
    <span className={'phase ' + r.phase}>
      {active(r.phase) ? (
        <span className="pulse" />
      ) : r.phase === 'approval' ? (
        <ShieldCheck />
      ) : r.phase === 'failed' || r.phase === 'uncertain' ? (
        <TriangleAlert />
      ) : r.phase === 'done' ? (
        <CircleCheck />
      ) : null}
      {phaseLabels[r.phase]}
    </span>
  )
}

export function RunDetail({ id }: { id: string }) {
  const { state, execute, go, busy } = useOrbit()
  const r = state.runs.find((row) => row.id === id)
  if (!r)
    return (
      <Dialog title="작업 기록">
        <p>처리된 요청은 작업 기록에서 확인하세요.</p>
      </Dialog>
    )
  const t = state.threads.find((t) => t.id === r.thread)!
  return (
    <Dialog title={r.title ?? '직접 요청'}>
      <div className="line">
        <Avatar thread={t} />
        <b>{t.name}</b>
        <Time at={r.created} />
        <Phase run={r} />
      </div>
      <RunImages run={r} />
      <p className="copy">{r.prompt}</p>
      {r.directions?.length ? <Directions run={r} /> : null}
      {r.phase === 'approval' ? (
        <Review run={r} />
      ) : (
        <>
          {r.result && (
            <div className="reply">
              <h3>실행 결과</h3>
              {r.phase === 'done' ? <Reply text={r.result} /> : <p className="copy">{r.result}</p>}
            </div>
          )}
          {r.finished && <small>종료 · {formatKST(r.finished)}</small>}
          <div className="actions">
            {['queued', 'running'].includes(r.phase) && (
              <button disabled={busy} onClick={() => void execute({ type: 'run.cancel', id })}>
                <Square />
                {r.phase === 'queued' ? '취소' : '중단'}
              </button>
            )}
            {r.unread === 1 && (
              <button disabled={busy} onClick={() => void execute({ type: 'run.read', id })}>
                읽음 처리
              </button>
            )}
            <button className="primary" onClick={() => go('thread', t.id)}>
              대화 열기
              <ArrowRight />
            </button>
          </div>
        </>
      )}
    </Dialog>
  )
}

function RunRow({ run, quickRead, excerpt }: { run: Run; quickRead?: boolean; excerpt?: string }) {
  const { state, edit, execute, busy } = useOrbit()
  const owner = state.threads.find((t) => t.id === run.thread)!
  return (
    <div data-turn={run.id} className={'run-item' + (run.unread ? ' unread' : '')}>
      <button className="run-row" onClick={() => edit({ kind: 'run', id: run.id })}>
        <Avatar thread={owner} />
        <span className="row-text">
          <b>{run.title ?? run.prompt}</b>
          <small>
            {owner.name}
            {(excerpt || run.result) && ' · '}
            {excerpt || (run.result && taskPreview(run.result))}
          </small>
        </span>
        <Phase run={run} />
        <Time at={run.created} />
      </button>
      {quickRead && run.unread === 1 && (
        <Icon
          label="읽음 처리"
          className="icon quick-read"
          disabled={busy}
          onClick={() => void execute({ type: 'run.read', id: run.id })}
        >
          <Check />
        </Icon>
      )}
    </div>
  )
}

const historyFilters = [
  ['all', '전체'],
  ['open', '진행·대기'],
  ['automation', '자동화'],
  ['failed', '확인 필요'],
] as const
type HistoryFilter = (typeof historyFilters)[number][0]

export function Operations({ history = false }: { history?: boolean }) {
  const { state, edit, go, earlier, execute, busy, current } = useOrbit()
  const staff = state.threads.filter((t) => t.kind === 'staff' && !t.archived)
  const initialFilter: HistoryFilter =
    history && historyFilters.some(([k]) => k === current) ? (current as HistoryFilter) : 'all'
  const [filter, set] = useState<HistoryFilter>(initialFilter)
  const [query, setQuery] = useState('')
  const [markingAll, setMarkingAll] = useState(false)
  useEffect(() => {
    if (history && current && historyFilters.some(([k]) => k === current)) {
      set(current as HistoryFilter)
    }
  }, [history, current])
  const runs = state.runs.toReversed()
  const activeRuns = runs.filter((row) => active(row.phase))
  const awaiting = runs.filter((row) => row.phase === 'approval')
  const pendingOffers = runs.flatMap((row) => (row.offers ?? []).filter((o) => o.status === 'pending'))
  const results = runs.filter((row) => row.phase !== 'approval' && !!row.unread)
  const needsCount = awaiting.length + pendingOffers.length + results.length
  const viewSwitch = (
    <div className="segment inbox-switch" role="group" aria-label="보기 전환">
      <button type="button" aria-pressed={!history} onClick={() => go('inbox')}>
        확인 필요{needsCount > 0 ? ' ' + needsCount : ''}
      </button>
      <button type="button" aria-pressed={history} onClick={() => go('history')}>
        전체 기록
      </button>
    </div>
  )
  if (history) {
    const counts: Record<HistoryFilter, number> = {
      all: runs.length,
      open: runs.filter((r) => pending(r.phase)).length,
      automation: runs.filter((r) => !!r.automation).length,
      failed: runs.filter((r) => ['failed', 'uncertain'].includes(r.phase)).length,
    }
    const q = query.trim().toLowerCase()
    const rows = runs.flatMap((r) => {
      const matchFilter =
        filter === 'all' ||
        (filter === 'open'
          ? pending(r.phase)
          : filter === 'automation'
            ? !!r.automation
            : ['failed', 'uncertain'].includes(r.phase))
      if (!matchFilter) return []
      const excerpt = q ? transcriptExcerpt(q, [r.result, r.prompt, r.title], r.directions) : undefined
      if (
        q &&
        !excerpt &&
        !state.threads
          .find((t) => t.id === r.thread)
          ?.name.toLowerCase()
          .includes(q)
      )
        return []
      return [{ run: r, excerpt }]
    })
    return (
      <article className="page activity-page">
        <header className="heading">
          <h1>작업 기록</h1>
          {viewSwitch}
        </header>
        <div className="filter-bar">
          <div className="filter-pills" role="group" aria-label="기록 필터">
            {historyFilters.map(([key, label]) => (
              <button key={key} type="button" aria-pressed={filter === key} onClick={() => set(key)}>
                {label}
                <span>{counts[key]}</span>
              </button>
            ))}
          </div>
          <div className="filter-search">
            <Search aria-hidden />
            <input
              type="search"
              aria-label="작업 검색"
              placeholder="작업, 봇 검색"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>
        {rows.length ? (
          rows.map(({ run, excerpt }) => <RunRow run={run} key={run.id} excerpt={excerpt} />)
        ) : (
          <Empty icon={<History />} title={q ? '일치하는 기록이 없습니다' : '표시할 작업이 없습니다'}>
            {q && (
              <button className="plain" onClick={() => setQuery('')}>
                검색 초기화
              </button>
            )}
          </Empty>
        )}
        {state.earlier && (
          <button className="plain more" onClick={earlier}>
            이전 기록 더 보기
          </button>
        )}
      </article>
    )
  }
  if (
    !staff.length &&
    !results.length &&
    !awaiting.length &&
    !pendingOffers.length &&
    !state.projects.length
  ) {
    return (
      <Empty icon={<img src="/axis.svg" alt="" />} title="첫 봇을 추가하세요">
        <p>봇마다 하나의 대화에서 요청과 보고를 이어갑니다.</p>
        <button className="primary" onClick={() => edit({ kind: 'staff' })}>
          <Plus />봇 추가
        </button>
        <button className="plain" onClick={() => edit({ kind: 'project' })}>
          폴더부터 연결하기
          <ArrowRight />
        </button>
      </Empty>
    )
  }
  const threads = state.threads.filter((t) => !t.archived)
  const recent = [...new Set([...runs.map((r) => r.thread), ...threads.map((t) => t.id)])]
    .map((id) => threads.find((t) => t.id === id))
    .filter((t) => !!t)
    .slice(0, 4)
  async function markAllRead() {
    if (markingAll || busy || !results.length) return
    setMarkingAll(true)
    try {
      for (const r of results) {
        const ok = await execute({ type: 'run.read', id: r.id })
        if (!ok) break
      }
    } finally {
      setMarkingAll(false)
    }
  }
  return (
    <article className="page activity-page">
      <header className="heading">
        <h1>받은함</h1>
        <div className="actions">
          {results.length > 0 && (
            <button className="plain" disabled={busy || markingAll} onClick={() => void markAllRead()}>
              <CheckCheck />
              모두 읽음
            </button>
          )}
          {viewSwitch}
        </div>
      </header>
      {activeRuns.length > 0 && (
        <section className="live-strip" aria-label="진행 중인 작업">
          <h3 className="section-title live">
            진행 중 <span>{activeRuns.length}</span>
          </h3>
          {activeRuns.map((r) => {
            const t = state.threads.find((row) => row.id === r.thread)!
            return (
              <div className="live-row" key={r.id} data-turn={r.id}>
                <button className="plain live-main" onClick={() => go('thread', t.id)}>
                  <span className="pulse" aria-hidden />
                  <Avatar thread={t} />
                  <b className="truncate">{t.name}</b>
                  <span className="truncate live-prompt">{r.title || r.prompt}</span>
                </button>
                <Icon
                  label="실행 중단"
                  disabled={busy}
                  onClick={() => void execute({ type: 'run.cancel', id: r.id })}
                >
                  <Square />
                </Icon>
              </div>
            )
          })}
        </section>
      )}
      {awaiting.length > 0 && (
        <section>
          <h3 className="section-title urgent">
            승인 요청 <span>{awaiting.length}</span>
          </h3>
          {awaiting.map((r) => {
            const t = state.threads.find((t) => t.id === r.thread)!
            return (
              <div className="request" key={r.id}>
                <div className="request-head">
                  <div className="line">
                    <Avatar thread={t} />
                    <b>{t.name}</b>
                    <span className="phase approval">
                      <ShieldCheck />
                      승인 대기
                    </span>
                  </div>
                  <Time at={r.created} />
                </div>
                <h2>{r.title || '직접 요청'}</h2>
                <RunImages run={r} />
                <p className="request-prompt copy">{r.prompt}</p>
                <Review run={r} />
              </div>
            )
          })}
        </section>
      )}
      {pendingOffers.length > 0 && (
        <section>
          <h3 className="section-title">
            봇 제안 <span>{pendingOffers.length}</span>
          </h3>
          <div className="inbox-offers">
            {pendingOffers.map((o) => (
              <OfferCard key={o.id} offer={o} />
            ))}
          </div>
        </section>
      )}
      {!!results.length && (
        <section>
          <div className="subhead">
            <h3 className="section-title">
              새 보고 <span>{results.length}</span>
            </h3>
          </div>
          {results.map((r) => (
            <RunRow run={r} key={r.id} quickRead />
          ))}
        </section>
      )}
      {!awaiting.length && !pendingOffers.length && !results.length && !activeRuns.length && (
        <div className="caught-up">
          <CircleCheck />
          <div>
            <b>모두 확인했습니다</b>
            <p>새로운 승인 요청과 자동화 결과가 여기에 도착합니다.</p>
          </div>
        </div>
      )}
      {recent.length > 0 && (
        <section className="continue">
          <div className="subhead">
            <h2>빠른 이어가기</h2>
            <div className="actions">
              <button className="plain" onClick={() => edit({ kind: 'session' })}>
                <Plus />새 대화
              </button>
              <button className="plain" onClick={() => edit({ kind: 'staff' })}>
                <Plus />봇 추가
              </button>
            </div>
          </div>
          <div className="continue-grid">
            {recent.map((t) => {
              const latest = runs.find((r) => r.thread === t.id)
              const isRunning = activeRuns.some((r) => r.thread === t.id)
              const isWaiting = awaiting.some((r) => r.thread === t.id)
              return (
                <button
                  key={t.id}
                  data-thread={t.id}
                  className="resume-card"
                  onClick={() => go('thread', t.id)}
                >
                  <div className="resume-top">
                    <Avatar thread={t} />
                    <b className="truncate">{botLabel(t)}</b>
                    {isRunning ? (
                      <span className="pulse" aria-label="실행 중" />
                    ) : isWaiting ? (
                      <span className="dot-approval" aria-label="승인 대기" />
                    ) : latest ? (
                      <Time at={latest.created} />
                    ) : null}
                  </div>
                  <small className="truncate">
                    {latest?.title || latest?.prompt || botRole(t) || t.project}
                  </small>
                </button>
              )
            })}
          </div>
        </section>
      )}
    </article>
  )
}
