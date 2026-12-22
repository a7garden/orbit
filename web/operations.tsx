import { useState } from 'react'
import {
  ArrowRight,
  CircleCheck,
  Clock3,
  History,
  Folder,
  Pause,
  Pencil,
  Play,
  Plus,
  ShieldCheck,
  Square,
  TriangleAlert,
} from 'lucide-react'
import { active, pending, phaseLabels, formatKST, repeatLabel, type Run } from '../shared/model.ts'
import { ProjectMark } from './marks.tsx'
import { Avatar, Dialog, Empty, Icon, Review, Time, useOrbit } from './ui.tsx'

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
      <p className="copy">{r.prompt}</p>
      {r.phase === 'approval' ? (
        <Review run={r} />
      ) : (
        <>
          {r.result && (
            <div className="reply">
              <h3>실행 결과</h3>
              <p className="copy">{r.result}</p>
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

function RunRow({ run }: { run: Run }) {
  const { state, edit } = useOrbit()
  const owner = state.threads.find((t) => t.id === run.thread)!
  return (
    <button className="run-row" onClick={() => edit({ kind: 'run', id: run.id })}>
      <Avatar thread={owner} />
      <span className="row-text">
        <b>{run.title ?? run.prompt}</b>
        <small>
          {owner.name} · {run.result || run.prompt}
        </small>
      </span>
      <Phase run={run} />
      <Time at={run.created} />
    </button>
  )
}

export function Operations({ history = false }: { history?: boolean }) {
  const { state, edit, go, earlier } = useOrbit()
  const staff = state.threads.filter((t) => t.kind === 'staff' && !t.archived)
  const [filter, set] = useState('all')
  const runs = state.runs.toReversed()
  const awaiting = runs.filter((row) => row.phase === 'approval')
  const results = runs.filter((row) => row.phase !== 'approval' && !!row.unread)
  if (history) {
    const rows = runs.filter(
      (r) =>
        filter === 'all' ||
        (filter === 'open'
          ? pending(r.phase)
          : filter === 'automation'
            ? r.automation
            : ['failed', 'uncertain'].includes(r.phase)),
    )
    return (
      <article className="page">
        <header className="heading">
          <h1>작업 기록</h1>
          <select value={filter} aria-label="기록 필터" onChange={(e) => set(e.target.value)}>
            <option value="all">전체</option>
            <option value="open">진행 및 대기</option>
            <option value="automation">자동화</option>
            <option value="failed">확인 필요</option>
          </select>
        </header>
        {rows.length ? (
          rows.map((r) => <RunRow run={r} key={r.id} />)
        ) : (
          <Empty icon={<History />} title="표시할 작업이 없습니다" />
        )}
        {state.earlier && (
          <button className="plain more" onClick={earlier}>
            이전 기록 더 보기
          </button>
        )}
      </article>
    )
  }
  if (!staff.length && !results.length && !awaiting.length && !state.projects.length) {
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
    .slice(0, 5)
  return (
    <article className="page">
      <header className="heading">
        <h1>받은함</h1>
        <button className="plain" onClick={() => go('history')}>
          <History />
          작업 기록
        </button>
      </header>
      {awaiting.length > 0 && (
        <section>
          <h3 className="section-title">
            승인 요청 <span>{awaiting.length}</span>
          </h3>
          {awaiting.map((r) => {
            const t = state.threads.find((t) => t.id === r.thread)!
            return (
              <div className="request" key={r.id}>
                <div className="line">
                  <Avatar thread={t} />
                  <b>{t.name}</b>
                  <Time at={r.created} />
                </div>
                <h2>{r.title}</h2>
                <p className="copy">{r.prompt}</p>
                <Review run={r} />
              </div>
            )
          })}
        </section>
      )}
      {!!results.length && (
        <section>
          <h3 className="section-title">
            새 보고 <span>{results.length}</span>
          </h3>
          {results.map((r) => (
            <RunRow run={r} key={r.id} />
          ))}
        </section>
      )}
      {!awaiting.length && !results.length && (
        <>
          <div className="caught-up">
            <CircleCheck />
            <div>
              <b>모두 확인했습니다</b>
              <p>새로운 승인 요청과 자동화 결과가 여기에 도착합니다.</p>
            </div>
          </div>
          {recent.length > 0 && (
            <section className="continue">
              <div className="subhead">
                <h2>대화 이어가기</h2>
                <button className="plain" onClick={() => edit({ kind: 'staff' })}>
                  <Plus />봇 추가
                </button>
              </div>
              {recent.map((t) => {
                const latest = runs.find((r) => r.thread === t.id)
                return (
                  <button key={t.id} className="link-row" onClick={() => go('thread', t.id)}>
                    <Avatar thread={t} />
                    <span className="row-text">
                      <b>{t.name}</b>
                      <small>{latest?.title || latest?.prompt || t.role || t.project}</small>
                    </span>
                    {latest && <Time at={latest.created} />}
                    <ArrowRight />
                  </button>
                )
              })}
            </section>
          )}
          {state.projects.length > 0 && (
            <section className="continue">
              <div className="subhead">
                <h2>프로젝트</h2>
                <button className="plain" onClick={() => edit({ kind: 'project' })}>
                  <Plus />
                  폴더 연결
                </button>
              </div>
              {state.projects.slice(0, 4).map((p) => (
                <button key={p.id} className="link-row" onClick={() => go('project', p.id)}>
                  <ProjectMark project={p} />
                  <span className="truncate">{p.id}</span>
                  <ArrowRight />
                </button>
              ))}
            </section>
          )}
        </>
      )}
    </article>
  )
}

export function Automations() {
  const { state, busy, execute, go, edit } = useOrbit()
  const [last, setLast] = useState('')
  const automations = state.automations.filter((a) => !state.threads.find((t) => t.id === a.thread)?.archived)
  return (
    <article className="page">
      <header className="heading">
        <h1>자동화</h1>
        <button className="primary" onClick={() => edit({ kind: 'automation' })}>
          <Plus />
          자동화 만들기
        </button>
      </header>
      {!automations.length ? (
        <Empty icon={<Clock3 />} title="등록된 자동화가 없습니다">
          <p>정해진 시간에 봇의 기존 대화로 업무를 보낼 수 있습니다.</p>
        </Empty>
      ) : (
        <>
          <div className="schedule-header">
            <span>업무와 담당 봇</span>
            <span>일정 · 한국 시간</span>
            <span>관리</span>
          </div>
          {automations.map((a) => {
            const t = state.threads.find((t) => t.id === a.thread)!
            const latest = state.runs.findLast((r) => r.automation === a.id)
            const disabled = !!a.paused || !!t.paused
            return (
              <div key={a.id} className="schedule">
                <button
                  className="plain row-text"
                  onClick={() => edit({ kind: 'automation', automation: a })}
                >
                  <b>{a.name}</b>
                  <small>
                    {t.name} · {a.approval ? '승인 후 실행' : '바로 실행'}
                  </small>
                </button>
                <div className="row-text">
                  <span>{repeatLabel(a.schedule)}</span>
                  <small>
                    {t.paused
                      ? '봇 일시 정지'
                      : a.paused
                        ? '일시 정지'
                        : a.due
                          ? '다음 ' + formatKST(a.due)
                          : a.schedule.kind === 'once'
                            ? '예약 종료'
                            : '요청할 때만 실행'}
                  </small>
                </div>
                <div className="actions">
                  <Icon label={a.name + ' 수정'} onClick={() => edit({ kind: 'automation', automation: a })}>
                    <Pencil />
                  </Icon>
                  <Icon
                    label={a.name + (a.paused ? ' 재개' : ' 일시 정지')}
                    disabled={busy}
                    onClick={() => void execute({ type: 'automation.pause', id: a.id, paused: !a.paused })}
                  >
                    {a.paused ? <Play /> : <Pause />}
                  </Icon>
                  <button
                    disabled={
                      busy || disabled || state.mode === 'offline' || (!!latest && pending(latest.phase))
                    }
                    onClick={async () => {
                      const id = await execute({
                        type: 'automation.run',
                        id: a.id,
                        request: crypto.randomUUID(),
                      })
                      if (id) setLast(id)
                    }}
                  >
                    지금 실행
                  </button>
                </div>
                {latest && (
                  <button className="last plain" onClick={() => edit({ kind: 'run', id: latest.id })}>
                    <Phase run={latest} />
                    {last === latest.id ? '방금 요청' : '최근 실행'} · <Time at={latest.created} />
                    <ArrowRight />
                  </button>
                )}
              </div>
            )
          })}
          <button className="plain more" onClick={() => go('history')}>
            전체 작업 기록
            <ArrowRight />
          </button>
        </>
      )}
    </article>
  )
}
