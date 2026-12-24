import { WebLink } from './links.tsx'
import { Interactive } from './intelligence.tsx'
import { parseWidget } from '../shared/intelligence.ts'
import { Fragment, memo, useEffect, useState, type ReactNode } from 'react'
import { marked, type Token, type Tokens } from 'marked'
import { Check, Copy } from 'lucide-react'
import type { Progress, Run } from '../shared/model.ts'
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
export const Reply = memo(function Reply({ text, interactive }: { text: string; interactive?: boolean }) {
  let result: ReactNode
  try {
    result =
      text.length > 150000 ? text : blocks(marked.lexer(text, { gfm: true, breaks: true }), 0, interactive)
  } catch {
    result = text
  }
  return (
    <div className="answer">
      {result}
      <div className="answer-buttons">
        <CopyText text={text} label="답변 복사" />
      </div>
    </div>
  )
})
// Catch up within a single progress interval. A replacement is a new message, not a delta.
function useStreamText(target: string) {
  const [shown, render] = useState('')
  useEffect(() => {
    if (
      !target.startsWith(shown) ||
      document.documentElement.classList.contains('less-motion') ||
      matchMedia('(prefers-reduced-motion: reduce)').matches ||
      target.length - shown.length > 512
    ) {
      render(target)
      return
    }
    const delta = Array.from(target.slice(shown.length))
    const start = performance.now()
    let frame = requestAnimationFrame(step)
    function step(time: number) {
      const n = Math.max(1, Math.ceil((delta.length * (time - start)) / 100))
      render(shown + delta.slice(0, n).join(''))
      if (n < delta.length) frame = requestAnimationFrame(step)
    }
    return () => cancelAnimationFrame(frame)
  }, [target])
  return target.startsWith(shown) ? shown : target
}

export function Working({
  run,
  follow,
  onTasks,
}: {
  run: Run
  follow: () => void
  onTasks: (tasks: NonNullable<Progress['tasks']>) => void
}) {
  const [live, set] = useState<Progress>()
  const [now, tick] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 1000)
    const abort = new AbortController()
    async function read() {
      const response = await fetch('/api/progress/' + run.id, {
        headers: { 'X-Orbit-Client': '1' },
        signal: abort.signal,
      })
      if (!response.ok || !response.body) return
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
      let buffer = ''
      try {
        for (;;) {
          const { done, value } = await reader.read()
          if (done) return
          buffer += value
          const lines = buffer.split('\n')
          buffer = lines.pop()!
          if (lines.length) set(JSON.parse(lines.at(-1)!))
        }
      } finally {
        void reader.cancel().catch(() => {})
      }
    }
    if (run.phase === 'running') void read().catch(() => {})
    return () => {
      abort.abort()
      clearInterval(timer)
    }
  }, [run.id, run.phase])
  const text = useStreamText(
    live?.tasks?.length
      ? live.text.replace(/^\s*\[작업 목록\]\s*\n(?:[-*] \[[ xX>!-]\] [^\n]+(?:\n|$))+/u, '')
      : (live?.text ?? ''),
  )
  useEffect(() => {
    if (live?.tasks) onTasks(live.tasks)
  }, [live])
  useEffect(() => {
    follow()
  }, [text])
  const seconds = Math.floor(Math.max(0, now - run.created) / 1000)
  return (
    <div className="answer streaming">
      {text && <p className="copy">{text}</p>}
      <div className="working" role="status" aria-live="polite">
        <span className="pulse" />
        <span className="working-label">
          {live?.tool ? '도구 실행 중' : live?.text ? '답변 작성 중' : '생각하는 중'}
        </span>
        {live?.tool && (
          <code className="tool-chip" title={live.tool}>
            {live.tool}
          </code>
        )}
        {live?.actions ? <span className="working-meta">도구 {live.actions}회</span> : null}
        <time aria-hidden="true">
          {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
        </time>
      </div>
    </div>
  )
}
