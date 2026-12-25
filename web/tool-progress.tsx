import {
  ChevronRight,
  FileText,
  FilePenLine,
  Search,
  Terminal,
  Wrench,
  FlaskConical,
  ListChecks,
  AlertCircle,
} from 'lucide-react'
import type { Progress, ToolSummary } from '../shared/model.ts'
import { groupTools } from './tool-groups.ts'
import { interpolate } from './locale.ts'
import './tool-progress.css'

function icon(name: string) {
  switch (name.toLowerCase()) {
    case 'bash':
    case 'shell':
    case 'terminal':
      return Terminal
    case 'read':
    case 'ls':
      return FileText
    case 'find':
    case 'grep':
    case 'search':
      return Search
    case 'edit':
    case 'write':
    case 'apply_patch':
      return FilePenLine
    default:
      return Wrench
  }
}

export function ToolProgress({
  saved,
  live,
  recovering = false,
}: {
  saved?: ToolSummary
  live?: Omit<Progress, 'text'>
  recovering?: boolean
}) {
  const activity = saved ?? live
  if (!activity || (!activity.actions && !live?.tool)) return null
  const calls = activity.calls ?? []
  const tests = calls.filter((c) => c.testRunner)
  const current = live && !recovering ? live.tool || calls.findLast((c) => c.state === 'active')?.name : null
  const Symbol = current ? icon(current) : activity.errors ? AlertCircle : ListChecks
  const status = (
    <>
      <Symbol size={15} aria-hidden />
      {current && <span className="tool-current truncate">{current}</span>}
      <span>{interpolate('도구 호출 {count}회', { count: String(activity.actions) })}</span>
      {tests.length > 0 && (
        <span>
          {interpolate('테스트 명령 {ok}/{total} 성공', {
            ok: String(tests.filter((c) => c.state === 'ended').length),
            total: String(tests.length),
          })}
        </span>
      )}
      {!!activity.errors && (
        <span className="tool-error">
          {interpolate('오류 {count}건', { count: String(activity.errors) })}
        </span>
      )}
      {!!activity.interrupted && (
        <span>{interpolate('중단 {count}건', { count: String(activity.interrupted) })}</span>
      )}
    </>
  )
  if (!calls.length)
    return (
      <div className="tool-progress">
        <div className="tool-line">{status}</div>
      </div>
    )
  const groups = groupTools(calls)
  const labels = {
    active: recovering ? '확인 중' : '호출 중',
    ended: '종료',
    error: '오류',
    interrupted: '중단',
  }
  return (
    <details className="tool-progress">
      <summary className="tool-line">
        <ChevronRight className="tool-chevron" size={13} aria-hidden />
        {status}
      </summary>
      <ol aria-label="도구 호출 내역">
        {activity.actions > calls.length && (
          <li>
            {interpolate('이전 호출 {count}회 생략', { count: String(activity.actions - calls.length) })}
          </li>
        )}
        {groups.map((call) => {
          const Mark = call.testRunner ? FlaskConical : icon(call.name)
          return (
            <li key={call.sequence} data-state={call.state}>
              <Mark size={14} aria-hidden />
              <code className="tool-chip" title={call.name}>
                {call.testRunner || call.name}
              </code>
              {call.count > 1 && <span>×{call.count}</span>}
              <span className="tool-state">{labels[call.state]}</span>
            </li>
          )
        })}
      </ol>
    </details>
  )
}
