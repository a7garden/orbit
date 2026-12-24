import { useEffect, useState } from 'react'
import { active, phaseLabels, type Run } from '../../shared/model.ts'
import { Status } from '../../web/kit.tsx'
import { useOrbit } from '../../web/ui.tsx'

function Elapsed({ created }: { created: number }) {
  const [now, update] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => update(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const seconds = Math.max(0, Math.floor((now - created) / 1000))
  return (
    <time title="실행 시간">
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
    </time>
  )
}

export function RunBar({ run, jump }: { run: Run; jump: () => void }) {
  const { busy, execute, edit } = useOrbit()
  const [, update] = useState(Date.now)
  const running = active(run.phase)
  const until = run.phase === 'done' && run.finished ? run.finished + 5000 : 0
  useEffect(() => {
    if (!until || until <= Date.now()) return
    const id = setTimeout(() => update(Date.now()), until - Date.now() + 1)
    return () => clearTimeout(id)
  }, [until])
  if (run.phase === 'queued' && run.resume_at) {
    const reset = run.resume_at
    return (
      <div className="resume-bar orbit-enter">
        <Status tone="warning">
          사용 한도 대기 · {new Date(reset).toLocaleString('ko-KR')} 이어가기 예정
        </Status>
        <button
          className="plain"
          disabled={busy}
          onClick={() => void execute({ type: 'queue.defer', id: run.id, reset })}
        >
          15분 미루기
        </button>
        <button
          className="plain"
          disabled={busy}
          onClick={() => void execute({ type: 'run.cancel', id: run.id })}
        >
          예약 취소
        </button>
      </div>
    )
  }
  const failed = run.phase === 'failed' || run.phase === 'uncertain'
  if (!running && !failed && until <= Date.now()) return null
  return (
    <div className="run-bar orbit-enter">
      <button className="plain" onClick={jump} title="요청으로 이동">
        <Status busy={running} tone={failed ? 'danger' : running ? 'neutral' : 'success'}>
          {phaseLabels[run.phase]}
          {running && <Elapsed created={run.started ?? run.created} />}
        </Status>
      </button>
      {failed && (
        <button className="plain" onClick={() => edit({ kind: 'run', id: run.id })}>
          실행 기록 보기
        </button>
      )}
    </div>
  )
}
