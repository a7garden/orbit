import { taskBlocks, withoutTasks, taskProgress } from '../shared/tasks.ts'
import { TaskDock } from './task-dock.tsx'
import { ToolProgress } from './tool-progress.tsx'
export { ToolProgress } from './tool-progress.tsx'
import { createContext, useContext, type ComponentType } from 'react'
import { watchProgress } from './progress.ts'
import { Interactive } from './intelligence.tsx'
import { parseWidget } from '../shared/intelligence.ts'
import { Fragment, memo, useMemo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Token, Tokens } from 'marked'
import { parseDraft, type Draft } from './markdown-stream.ts'
import { Check, Copy } from 'lucide-react'
import type { Progress, Run, ToolSummary } from '../shared/model.ts'
import { Icon } from './icon.tsx'

type LinkProps = { href: string; children: ReactNode }
// The shell that owns navigation supplies its link handler. No desktop
// workspace, plugin registry or preferences are needed to render a reply.
export const ReplyLink = createContext<ComponentType<LinkProps>>(({ children }) => <>{children}</>)
function WebLink(props: LinkProps) {
  const Link = useContext(ReplyLink)
  return <Link {...props} />
}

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
          Promise.resolve()
            .then(() => navigator.clipboard.writeText(text))
            .then(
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
        if (t.lang === 'orbit-ui' && depth === 0) {
          const spec = parseWidget(t.text)
          if (spec) return <Interactive spec={spec} enabled={interactive} key={t.text} />
          return (
            <div className="visual-invalid">
              시각화 형식을 확인해 주세요.
              <CopyText text={t.text} label="코드 복사" />
            </div>
          )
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

export const Markdown = memo(function Markdown({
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

export type ReplyStatus = Omit<Progress, 'text'> & { writing: boolean; recovering: boolean }
export type PendingReply = {
  run: Run
  details: boolean
  onStatus: (status: ReplyStatus) => void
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
  const source = pending ? (live?.text ?? '') : text
  const streaming = !!pending
  const blocks = useMemo(() => taskBlocks(source, streaming), [source, streaming])
  const shown = streaming ? withoutTasks(source, blocks) : source
  const plan = blocks.at(-1)
  const planOnly = !pending && !!plan && !withoutTasks(source, blocks)
  // Only publish changes in activity. Streaming answer tokens stay in this
  // component; they must not rerender the composer and the entire transcript.
  const prior = useRef('')
  useEffect(() => {
    if (!pending) return
    const { text: _, ...metadata } = live ?? { text: '', tool: null, actions: 0 }
    const status = { ...metadata, writing: !!shown, recovering }
    const signature = JSON.stringify(status)
    if (prior.current !== signature) {
      prior.current = signature
      pending.onStatus(status)
    }
  }, [live, recovering, !!shown])
  return (
    <div className={pending ? 'answer streaming' : 'answer'}>
      {!pending && plan ? (
        <>
          {blocks.map((block, i) => {
            const before = source.slice(blocks[i - 1]?.end ?? 0, block.start)
            return (
              <Fragment key={block.start}>
                {before.trim() && <Markdown text={before} streaming={false} interactive={interactive} />}
                <details className="answer-plan" open={planOnly}>
                  <summary>
                    작업 목록 <span>{taskProgress(block.tasks)}</span>
                  </summary>
                  <TaskDock tasks={block.tasks} />
                </details>
              </Fragment>
            )
          })}
          <Markdown text={source.slice(plan.end)} streaming={false} interactive={interactive} />
        </>
      ) : (
        <Markdown text={shown} streaming={!!pending} interactive={!pending && interactive} />
      )}
      {pending?.details && live ? (
        <ToolProgress live={live} recovering={recovering} />
      ) : (
        !pending && activity && <ToolProgress saved={activity} />
      )}
      {!pending && (
        <div className="answer-buttons">
          <CopyText text={text} label="답변 복사" />
        </div>
      )}
    </div>
  )
})
