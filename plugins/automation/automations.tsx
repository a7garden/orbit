import { useState } from 'react'
import { ArrowRight, Clock3, History, Pause, Pencil, Play, Plus, ShieldCheck, Zap } from 'lucide-react'
import { pending, formatKST, repeatLabel } from '../../shared/model.ts'
import { forThread } from '../../shared/preferences.ts'
import { Avatar, Empty, Icon, Time, useOrbit } from '../../web/ui.tsx'

import { Phase } from '../activity/operations.tsx'
export function Automations() {
  const { state, busy, execute, go, edit } = useOrbit()
  const [last, setLast] = useState('')
  const automations = state.automations.filter(
    (a) => !a.archived && !state.threads.find((t) => t.id === a.thread)?.archived,
  )
  const activeCount = automations.filter((a) => !a.paused).length
  return (
    <article className="page activity-page">
      <header className="heading">
        <div className="line">
          <h1>자동화</h1>
          {automations.length > 0 && <span className="count-pill">{activeCount} 활성</span>}
        </div>
        <div className="actions">
          {automations.length > 0 && (
            <button className="plain" onClick={() => go('history', 'automation')}>
              <History />
              실행 기록
            </button>
          )}
          <button className="primary" onClick={() => edit({ kind: 'automation' })}>
            <Plus />
            자동화 만들기
          </button>
        </div>
      </header>
      {!automations.length ? (
        <Empty icon={<Clock3 />} title="등록된 자동화가 없습니다">
          <p>정해진 시간에 봇의 기존 대화로 정기 업무를 보낼 수 있습니다.</p>
          <button className="primary" onClick={() => edit({ kind: 'automation' })}>
            <Plus />첫 자동화 만들기
          </button>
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
            const review = a.approval || state.policy?.requireApproval || forThread(state, t).approve
            const awaitingApproval = latest?.phase === 'approval'
            const isRunning = !!latest && pending(latest.phase) && !awaitingApproval
            const disabled = !!a.paused || !!t.paused
            const runLabel = isRunning
              ? '진행 중'
              : t.paused
                ? '봇 정지됨'
                : a.paused
                  ? '정지됨'
                  : state.mode === 'offline'
                    ? '오프라인'
                    : '지금 실행'
            return (
              <div key={a.id} data-schedule={a.id} className="schedule">
                <button
                  className="plain schedule-owner"
                  onClick={() => edit({ kind: 'automation', automation: a })}
                >
                  <Avatar thread={t} />
                  <span className="row-text">
                    <b>{a.name}</b>
                    <small className="schedule-meta">
                      <span>{t.name}</span>
                      <span className={'auto-badge ' + (review ? 'gated' : 'direct')}>
                        {review ? <ShieldCheck /> : <Zap />}
                        {review ? '승인 필요' : '바로 실행'}
                      </span>
                    </small>
                  </span>
                </button>
                <div className="row-text">
                  <span>{repeatLabel(a.schedule)}</span>
                  {a.skipped_at != null && (
                    <small>
                      {a.skip_reason === 'expired' ? '지연 허용 시간 초과' : '기존 요청 처리 중으로 건너뜀'} ·{' '}
                      {formatKST(a.skipped_at)}
                    </small>
                  )}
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
                  {awaitingApproval ? (
                    <button className="primary" onClick={() => edit({ kind: 'run', id: latest.id })}>
                      승인 검토
                    </button>
                  ) : (
                    <button
                      disabled={busy || disabled || state.mode === 'offline' || isRunning}
                      title={
                        isRunning
                          ? '이전 요청이 진행 중입니다.'
                          : disabled
                            ? '일시 정지를 해제한 뒤 실행하세요.'
                            : state.mode === 'offline'
                              ? 'Pi 연결 후 실행할 수 있습니다.'
                              : undefined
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
                      {runLabel}
                    </button>
                  )}
                </div>
                {latest && (
                  <button className="last plain" onClick={() => edit({ kind: 'run', id: latest.id })}>
                    <Phase run={latest} />
                    <span>
                      {last === latest.id ? '방금 요청' : '최근 실행'} · <Time at={latest.created} />
                    </span>
                    <ArrowRight />
                  </button>
                )}
              </div>
            )
          })}
        </>
      )}
    </article>
  )
}
