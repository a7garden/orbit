import { WebLink } from './links.tsx'
import { watchProgress } from './progress.ts'
import { Interactive } from './intelligence.tsx'
import { parseWidget } from '../shared/intelligence.ts'
import { Fragment, memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Token, Tokens } from 'marked'
import { parseDraft, type Draft } from './markdown-stream.ts'
import { Check, ChevronRight, Copy } from 'lucide-react'
import type { Progress, Run, ToolActivity, ToolSummary } from '../shared/model.ts'
import { Icon } from './ui.tsx'

export function CopyText({ text, label = '복사' }: { text: string; label?: string }) {
  const [status, set] = useState('')
  useEffect(() => {
    if (!status) return
    const delay = setTimeout(() => set(''), 1900)
    return () => clearTimeout(delay)
  }, [status])
  return (
    <span className="copy-action">
      <Icon
        label={status || label}
        onClick={() =>
          navigator.clipboard.writeText(text).then(
            () => set('복사됨'),
            () => set('복사 실패'),
          )
        }
      >
        {status === '복사됨' ? <Check /> : <Copy />}
      </Icon>
      {status && <small role="status">{status}</small>}
    </span>
  )
}
// Markdown is tokenized, never injected. No remote images, raw HTML or executable URLs.
function blocks(tokens: Token[], depth = 0, interactive = false): ReactNode {
  if (depth > 16) return tokens.map((t) => t.raw).join('')
  function render(t: Token): ReactNode {
    const inner = () =>
      'tokens' in t && t.tokens ? blocks(t.tokens, depth + 1) : 'text' in t ? String(t.text) : t.raw
    switch (t.type) {
      case 'space':
        return null
      case 'text': {
        const value = inner()
        // GFM leaves bold quoted names followed by a Korean particle as literal
        // stars. Only adjust plain text, never code, links or escaped delimiters.
        if (typeof value === 'string' && value.includes('**')) {
          const parts = value.split(/\*\*([‘“「『][^*\n]{1,120}[’”」』])\*\*(?=[가-힣])/u)
          if (parts.length > 1)
            return parts.map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part))
        }
        return value
      }
      case 'escape':
        return inner()
      case 'paragraph':
        return <p>{inner()}</p>
      case 'strong':
        return <strong>{inner()}</strong>
      case 'em':
        return <em>{inner()}</em>
      case 'del':
        return <del>{inner()}</del>
      case 'heading':
        return t.depth < 3 ? <h2>{inner()}</h2> : <h3>{inner()}</h3>
      case 'hr':
        return <hr />
      case 'br':
        return <br />
      case 'codespan':
        return <code>{t.text}</code>
      case 'code':
        if (interactive && t.lang === 'orbit-ui') {
          const spec = parseWidget(t.text)
          if (spec) return <Interactive spec={spec} key={t.text} />
        }
        return (
          <div className="codeblock">
            <div>
              <span>{t.lang?.split(' ')[0] || '코드'}</span>
              <CopyText text={t.text} label="코드 복사" />
            </div>
            <pre>
              <code>{t.text}</code>
            </pre>
          </div>
        )
      case 'blockquote':
        return <blockquote>{inner()}</blockquote>
      case 'list': {
        const items = (t as Tokens.List).items.map((it, i) => (
          <li key={i}>
            {it.task ? (it.checked ? '☑ ' : '☐ ') : null}
            {blocks(
              it.tokens.filter((token) => token.type !== 'checkbox'),
              depth + 1,
            )}
          </li>
        ))
        return t.ordered ? <ol start={Number(t.start)}>{items}</ol> : <ul>{items}</ul>
      }
      case 'table': {
        const table = t as Tokens.Table
        return (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {table.header.map((v, i) => (
                    <th key={i}>{blocks(v.tokens, depth + 1)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((row, i) => (
                  <tr key={i}>
                    {row.map((v, j) => (
                      <td key={j}>{blocks(v.tokens, depth + 1)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      }
      case 'link':
        return (
          <span className="answer-link" title={t.href}>
            <WebLink href={t.href}>{inner()}</WebLink>
            {t.href !== t.text && <CopyText label="링크 복사" text={t.href} />}
          </span>
        )
      default:
        return t.raw
    }
  }
  return tokens.map((t, i) => <Fragment key={i}>{render(t)}</Fragment>)
}
const Block = memo(function Block({ token, interactive }: { token: Token; interactive?: boolean }) {
  return blocks([token], 0, interactive)
})

const Markdown = memo(function Markdown({
  text,
  interactive,
  streaming,
}: {
  text: string
  interactive?: boolean
  streaming: boolean
}) {
  const previous = useRef<Draft | undefined>(undefined)
  let draft: Draft | undefined
  try {
    if (text.length <= 150000) draft = parseDraft(text, streaming ? previous.current : undefined)
  } catch {
    // Render malformed or excessively nested input as plain text.
  }
  useLayoutEffect(() => {
    previous.current = streaming ? draft : undefined
  })
  return draft
    ? draft.tokens.map((token, i) => <Block key={i} token={token} interactive={interactive} />)
    : text
})

export function ToolProgress({
  live,
  saved,
  recovering,
  seconds = 0,
}: {
  live?: Progress
  saved?: ToolSummary
  recovering?: boolean
  seconds?: number
}) {
  const activity = saved ?? live
  const calls = activity?.calls
  const tests = calls?.filter((c) => c.testRunner)
  const label = recovering
    ? '답변 다시 연결 중…'
    : live?.tool
      ? '도구 호출 중'
      : live?.text
        ? '답변 작성 중'
        : '생각하는 중'
  const status = (
    <>
      {!saved && (
        <>
          <span className="pulse" />
          <span className="working-label" role="status">
            {label}
          </span>
          {!recovering && live?.tool && (
            <code className="tool-chip" title={live.tool}>
              {live.tool}
            </code>
          )}
        </>
      )}
      {tests?.map((c) => (
        <span key={c.sequence} className={c.state === 'error' ? 'tool-error' : 'tool-chip'}>
          {c.testRunner} · {c.state === 'ended' ? '통과' : '실패'}
        </span>
      ))}
      {activity?.actions ? <span className="working-meta">도구 {activity.actions}회</span> : null}
      {activity?.errors ? <span className="tool-error">오류 {activity.errors}건</span> : null}
      {activity?.interrupted ? <span>중단 {activity.interrupted}건</span> : null}
      {!saved && (
        <time aria-hidden="true">
          {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
        </time>
      )}
    </>
  )
  if (!calls?.length || !activity) return <div className="working">{status}</div>
  const groups: (ToolActivity & { count: number })[] = []
  for (const call of calls) {
    const last = groups.at(-1)
    if (
      last &&
      last.name === call.name &&
      last.state === call.state &&
      last.sequence + last.count === call.sequence
    )
      last.count++
    else groups.push({ ...call, count: 1 })
  }
  const labels = {
    active: recovering ? '확인 중' : '호출 중',
    ended: '종료',
    error: '오류',
    interrupted: '중단',
  }
  return (
    <details className="tool-progress">
      <summary className="working">
        {status}
        <ChevronRight size={13} aria-hidden="true" />
      </summary>
      <ol aria-label="도구 호출 내역">
        {activity.actions > calls.length && <li>종료된 호출 {activity.actions - calls.length}회 생략</li>}
        {groups.map((call) => (
          <li key={call.sequence} data-state={call.state}>
            <span>{call.sequence}</span>
            <code className="tool-chip" title={call.name}>
              {call.name}
            </code>
            {call.count > 1 && <span>×{call.count}</span>}
            <span>{labels[call.state]}</span>
          </li>
        ))}
      </ol>
    </details>
  )
}

export type PendingReply = {
  run: Run
  details: boolean
  onTasks: (tasks: NonNullable<Progress['tasks']>) => void
}

export const Reply = memo(function Reply({
  text,
  interactive,
  pending,
  activity,
}: {
  text: string
  interactive?: boolean
  pending?: PendingReply
  activity?: ToolSummary
}) {
  const [live, set] = useState<Progress>()
  const [now, tick] = useState(Date.now)
  const [recovering, reconnect] = useState(false)
  const run = pending?.run
  useEffect(() => {
    if (run?.phase !== 'running') {
      set(undefined)
      return
    }
    // Keep the network reader independent of paint. Coalesce bursts and, for short
    // prose, reveal a word boundary between arrivals without queuing old frames.
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0
    let shown = ''
    const stop = watchProgress(
      run.id,
      (next) => {
        cancelAnimationFrame(frame)
        const paint = (value: Progress) => {
          shown = value.text
          set(value)
        }
        if (document.hidden || motion.matches || document.documentElement.classList.contains('less-motion')) {
          paint(next)
          return
        }
        frame = requestAnimationFrame((start) => {
          const added = next.text.slice(shown.length)
          if (
            shown &&
            next.text.length < 1500 &&
            next.text.startsWith(shown) &&
            added.length >= 8 &&
            added.length <= 100 &&
            /^[\p{L}\p{N} .,!?]+$/u.test(added)
          ) {
            const split = added.indexOf(' ', Math.floor(added.length / 3))
            if (split > 0 && split < added.length - 1) {
              paint({ ...next, text: shown + added.slice(0, split) })
              const finish = (now: number) => {
                if (now - start >= 24) paint(next)
                else frame = requestAnimationFrame(finish)
              }
              frame = requestAnimationFrame(finish)
              return
            }
          }
          paint(next)
        })
      },
      reconnect,
    )
    return () => {
      cancelAnimationFrame(frame)
      stop()
    }
  }, [run?.id, run?.phase])
  useEffect(() => {
    if (!pending?.details) return
    const timer = setInterval(() => tick(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [pending?.details])
  const shown = !pending
    ? text
    : live?.tasks?.length
      ? live.text.replace(/^\s*\[작업 목록\]\s*\n(?:[-*] \[[ xX>!-]\] [^\n]+(?:\n|$))+/u, '')
      : (live?.text ?? '')
  useEffect(() => {
    if (live?.tasks) pending?.onTasks(live.tasks)
  }, [live])
  const seconds = Math.floor(Math.max(0, now - (run?.created ?? now)) / 1000)
  return (
    <div className={pending ? 'answer streaming' : 'answer'}>
      <Markdown text={shown} streaming={!!pending} interactive={!pending && interactive} />
      {pending?.details || activity ? (
        <ToolProgress live={live} saved={activity} recovering={recovering} seconds={seconds} />
      ) : pending ? (
        recovering ? (
          <span role="status">답변 다시 연결 중…</span>
        ) : (
          !shown && <span role="status">작업 중…</span>
        )
      ) : null}
      {!pending && (
        <div className="answer-buttons">
          <CopyText text={text} label="답변 복사" />
        </div>
      )}
    </div>
  )
})
