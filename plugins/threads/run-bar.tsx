import { useEffect, useState } from 'react'
import { CheckCircle2, CircleAlert, Clock3, LoaderCircle, WifiOff } from 'lucide-react'
import { active, phaseLabels, type Run } from '../../shared/model.ts'
import { ToolProgress, type ReplyStatus } from '../../web/reply.tsx'
import { useOrbit } from '../../web/ui.tsx'
import { runExpiry, showRun } from './capsule-state.ts'
import type { Face } from './capsule.tsx'

function Elapsed({ created }: { created: number }) {
  const [now, update] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => update(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const seconds = Math.max(0, Math.floor((now - created) / 1000))
  return (
    <time title="실행 시간">{Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')}</time>
  )
}

function currentAction(name: string) {
  switch (name.toLowerCase()) {
    case 'read':
      return '파일 읽는 중'
    case 'edit':
    case 'write':
    case 'apply_patch':
      return '파일 수정 중'
    case 'grep':
    case 'find':
    case 'ls':
    case 'search':
      return '파일 검색 중'
    case 'bash':
    case 'shell':
    case 'terminal':
      return '명령 실행 중'
    default:
      return '도구 호출 중'
  }
}

export function useRunFace(
  run: Run | undefined,
  live: ReplyStatus | undefined,
  tools: boolean,
  stopping: boolean,
  jump: () => void,
): Face | undefined {
  const { edit } = useOrbit()
  const [, update] = useState(Date.now)
  const until = runExpiry(run)
  useEffect(() => {
    if (!until || until <= Date.now()) return
    const id = setTimeout(() => update(Date.now()), until - Date.now() + 1)
    return () => clearTimeout(id)
  }, [until])
  if (!run || !showRun(run, Date.now())) return
  const running = active(run.phase)
  const failed = run.phase === 'failed' || run.phase === 'uncertain'
  const reconnect = running && live?.recovering
  const label = stopping
    ? '중단 중…'
    : reconnect
      ? '답변 다시 연결 중…'
      : running && tools && live?.tool
        ? currentAction(live.tool)
        : running && live?.writing
          ? '답변 작성 중'
          : phaseLabels[run.phase]
  return {
    label,
    tone: failed ? 'red' : reconnect ? 'warn' : run.phase === 'done' ? 'ok' : 'muted',
    icon: failed
      ? CircleAlert
      : reconnect
        ? WifiOff
        : running
          ? LoaderCircle
          : run.phase === 'done'
            ? CheckCircle2
            : Clock3,
    spinning: running && !reconnect,
    meta: running ? <Elapsed key={run.id} created={run.started ?? run.created} /> : undefined,
    detail: (
      <div className="capsule-run">
        <p className="copy">{run.title || run.prompt}</p>
        {failed && run.result && <p className="copy">{run.result}</p>}
        {tools && running && live && <ToolProgress live={live} recovering={live.recovering} />}
        <div className="actions">
          <button className="plain" onClick={jump}>
            요청으로 이동
          </button>
          <button onClick={() => edit({ kind: 'run', id: run.id })}>실행 기록 보기</button>
        </div>
      </div>
    ),
  }
}

export function ResumeActions({ run }: { run: Run }) {
  const { busy, execute } = useOrbit()
  const reset = run.resume_at
  if (!reset) return null
  return (
    <div className="capsule-resume" data-turn={run.id} tabIndex={-1}>
      <time dateTime={new Date(reset).toISOString()}>{new Date(reset).toLocaleString()} 이어가기 예정</time>
      <div className="actions">
        <button
          className="plain"
          disabled={busy}
          onClick={() => void execute({ type: 'run.cancel', id: run.id })}
        >
          예약 취소
        </button>
        <button disabled={busy} onClick={() => void execute({ type: 'queue.defer', id: run.id, reset })}>
          15분 미루기
        </button>
      </div>
    </div>
  )
}
