import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Users,
  Clock3,
  Ellipsis,
  LoaderCircle,
  MessageCircleQuestion,
  Pin,
  PinOff,
  ShieldCheck,
  Square,
  SendHorizontal,
  ListChecks,
  ClipboardPenLine,
} from 'lucide-react'
import { active, phaseLabels, messageLimit } from '../../shared/model.ts'
import { roomMembers, audience, toggleRecipient } from '../../shared/rooms.ts'
import { readTasks, taskBlocks, taskProgress, withoutTasks } from '../../shared/tasks.ts'
import { botLabel } from '../builtin-labels.ts'
import { Markdown, Reply, ToolProgress } from '../reply.tsx'
import { VisualContext } from '../visual-host.tsx'
import { visualPng } from '../visual-image.ts'
import { TaskDock } from '../task-dock.tsx'
import { native, mobileAction, type Snapshot, type Connection, type Thread, type Turn } from './bridge.ts'
import { problem } from './connection.tsx'
import { Sheet, shortTime } from './ui.tsx'
import { Chats } from './home.tsx'
import type { Destination, Draft, Place, useSession } from './session.tsx'

type Panel =
  | { kind: 'info' | 'queue' | 'activity' | 'switch' | 'recipients' }
  | { kind: 'approval' | 'stop'; turn: Turn }
type Props = {
  host: Connection
  thread: Thread
  state: Snapshot
  live: ReturnType<typeof useSession>['live']
  online: boolean
  refresh: () => void
  read: (id: string) => void
  pin: (id: string) => void
  pins: string[]
  open: (destination: Destination) => void
  places: Map<string, Place>
  draft?: Draft
  save: (draft: Draft | undefined, request?: string) => void
  focus?: string
  back: () => void
  setSheet: (open: boolean) => void
  limit: number
  expand: (limit: number) => void
}
const empty = (): Draft => ({ text: '', request: crypto.randomUUID() })
function Timer({ since }: { since: number }) {
  const [now, set] = useState(Date.now)
  useEffect(() => {
    const id = setInterval(() => set(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  const seconds = Math.max(0, Math.floor((now - since) / 1000))
  return <time>{Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')}</time>
}
function Result({
  turn: r,
  interactive,
  live,
  read,
  open,
}: {
  turn: Turn
  interactive: boolean
  live: Props['live']
  read: Props['read']
  open: (panel: Panel) => void
}) {
  const progress = live?.id === r.id && active(r.phase) ? live.progress : undefined
  const prose = progress ? withoutTasks(progress.text, taskBlocks(progress.text, true)) : ''
  return (
    <article id={'run-' + r.id}>
      <div className="request">
        <div>
          {r.prompt}
          {r.attachments > 0 && <small>첨부 이미지는 호스트에서 확인하세요.</small>}
        </div>
      </div>
      {r.directions?.map((d, i) => (
        <div className="direction" key={i}>
          {d.priorReply && (
            <details>
              <summary>추가 지시 전 답변</summary>
              <Reply text={d.priorReply} />
            </details>
          )}
          <small>
            {d.status === 'accepted'
              ? '추가 지시 접수'
              : d.status === 'refused'
                ? '추가 지시 거절'
                : '추가 지시 확인 필요'}
          </small>
          <p>{d.prompt}</p>
        </div>
      ))}
      <div className="meta">
        <span>{r.speaker || r.title}</span>
        <time>{shortTime(r.created)}</time>
        {r.phase !== 'done' && (
          <span data-phase={r.phase}>{r.held ? '전송 보류' : phaseLabels[r.phase]}</span>
        )}
      </div>
      {r.phase === 'approval' && (
        <button className="review" onClick={() => open({ kind: 'approval', turn: r })}>
          <ShieldCheck />
          승인 요청 검토
          <ChevronRight />
        </button>
      )}
      {r.question && <p className="status-note">호스트에서 질문에 답하세요.</p>}
      {r.resume && <small>{new Date(r.resume).toLocaleString()} 이어가기 예정</small>}
      {r.result &&
        (r.phase === 'done' ? (
          <Reply text={r.result} activity={r.activity} interactive={interactive} />
        ) : (
          <p className="failure">{r.result}</p>
        ))}
      {progress && (
        <div className="answer">
          <Markdown text={prose} streaming />
          <ToolProgress live={progress} />
        </div>
      )}
      {r.unread > 0 && r.phase !== 'approval' && (
        <button className="read" onClick={() => read(r.id)}>
          <Check />
          읽음으로 표시
        </button>
      )}
    </article>
  )
}

export function Chat({
  host,
  thread: t,
  state,
  live,
  online,
  refresh,
  read,
  pin,
  pins,
  open: switchTo,
  draft = empty(),
  save,
  places,
  focus,
  back,
  setSheet,
  limit,
  expand,
}: Props) {
  const [panel, show] = useState<Panel>()
  const [query, search] = useState('')
  const pinned = pins.includes(t.id)
  const [busy, work] = useState(false)
  const [error, fail] = useState('')
  const [away, move] = useState(false)
  const scroll = useRef<HTMLDivElement>(null)
  const end = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const initial = useRef(true),
    follow = useRef(true)
  const loaded = useRef(limit)
  const anchor = useRef<{ id: string; offset: number } | undefined>(undefined)
  const runs = state.runs
  const priorRuns = useRef(runs)
  const running = runs.find((r) => active(r.phase))
  const next = runs.find((r) => r.phase === 'approval')
  const queued = runs.filter((r) => r.phase === 'queued')
  const waiting = runs.find((r) => r.question)
  const current = running?.id === live?.id ? live?.progress : undefined
  const tasks = current?.tasks ?? (current ? readTasks(current.text) : [])
  const members = t.kind === 'room' ? roomMembers(t, state.threads) : []
  const targets = t.kind === 'room' ? audience(draft.text, members) : undefined
  const locked = !online || t.paused > 0 || state.mode === 'offline' || busy || !!draft.sending
  const approval = panel?.kind === 'approval' ? panel.turn : undefined
  const stopping = panel?.kind === 'stop' ? panel.turn : undefined
  const valid =
    approval &&
    runs.some((r) => r.id === approval.id && r.phase === 'approval' && r.revision === approval.revision)
  const title = botLabel(t)
  // Restore the first visible turn, not a pixel distance from a moving tail.
  useLayoutEffect(() => {
    const el = scroll.current!
    initial.current = true
    const observer = new ResizeObserver(() => {
      if (follow.current) jump()
    })
    observer.observe(el)
    observer.observe(end.current!)
    return () => {
      observer.disconnect()
      const top = el.getBoundingClientRect().top
      const first = Array.from(el.querySelectorAll('article')).find(
        (node) => node.getBoundingClientRect().bottom > top,
      )
      if (!follow.current && first)
        places.set(t.id, {
          run: first.id.slice(4),
          offset: first.getBoundingClientRect().top - top,
          limit: loaded.current,
        })
      else places.delete(t.id)
    }
  }, [t.id, focus, places])
  useEffect(() => {
    setSheet(!!panel)
    return () => setSheet(false)
  }, [!!panel, setSheet])
  useLayoutEffect(() => {
    const field = input.current
    if (field) {
      field.style.height = 'auto'
      field.style.height = Math.min(128, field.scrollHeight) + 'px'
    }
  }, [draft.text])
  function jump() {
    const el = scroll.current
    if (el) el.scrollTop = el.scrollHeight
    follow.current = true
    move(false)
  }
  function locate() {
    const el = scroll.current!
    follow.current = el.scrollHeight - el.clientHeight - el.scrollTop < 50
    move(!follow.current)
  }
  useLayoutEffect(() => {
    const el = scroll.current!
    // Don't consume a pagination anchor on the render that requests more.
    const changed = runs !== priorRuns.current
    priorRuns.current = runs
    const saved = anchor.current
    if (saved && changed) {
      loaded.current = limit
      const first = document.getElementById(saved.id)
      if (first) el.scrollTop += first.getBoundingClientRect().top - saved.offset
      anchor.current = undefined
      locate()
    } else if (initial.current) {
      const place = !focus ? places.get(t.id) : undefined
      const id = focus ?? place?.run
      const item = id && document.getElementById('run-' + id)
      if (item) {
        el.scrollTop +=
          item.getBoundingClientRect().top - el.getBoundingClientRect().top - (place?.offset ?? 8)
        locate()
      } else jump()
      initial.current = false
    } else if (follow.current) jump()
  }, [runs, live, focus])
  function edit(value: Draft) {
    save(value)
    fail('')
  }
  function addSelection(value: string) {
    const text = (draft.text ? draft.text + '\n' : '') + '선택: ' + value
    if (text.length > messageLimit) return false
    edit({ ...empty(), text })
    input.current?.focus({ preventScroll: true })
    return true
  }
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (locked || !draft.text.trim() || targets?.error) return
    work(true)
    fail('')
    const sent = draft
    save({ ...sent, sending: true })
    try {
      await mobileAction(host, {
        type: 'message.send',
        thread: t.id,
        prompt: sent.text.trim(),
        request: sent.request,
        ...(targets ? { recipients: targets.bots.map((b) => b.id), roomRevision: t.roomRevision } : {}),
      })
      save(undefined, sent.request)
      input.current?.blur()
      jump()
      refresh()
    } catch (e) {
      save({ ...sent, uncertain: true }, sent.request)
      fail(problem(e))
      refresh()
    } finally {
      work(false)
    }
  }
  async function action(command: object) {
    if (busy || !online) return
    work(true)
    fail('')
    try {
      await mobileAction(host, command)
      show(undefined)
      void native('feedback')
    } catch (e) {
      fail(problem(e))
    } finally {
      work(false)
      refresh()
    }
  }
  function open(p: Panel) {
    input.current?.blur()
    fail('')
    show(p)
  }
  const close = () => {
    show(undefined)
    fail('')
  }
  const warning = error && (
    <p className="error" role="alert">
      {error}
    </p>
  )
  const status = next
    ? '승인 대기'
    : waiting
      ? '답변 대기'
      : running
        ? current?.tool
          ? '도구 호출 중'
          : current?.text
            ? '답변 작성 중'
            : '실행 중'
        : queued.length
          ? '전송 대기'
          : ''
  const Status = next ? ShieldCheck : waiting ? MessageCircleQuestion : running ? LoaderCircle : Clock3
  return (
    <>
      <header className="chat-header">
        <button className="tap" aria-label="뒤로" onClick={back}>
          <ChevronLeft />
        </button>
        <button
          className="chat-title"
          aria-label={title + ' · ' + '대화 전환'}
          onClick={() => {
            search('')
            open({ kind: 'switch' })
          }}
        >
          <strong>
            {title}
            <ChevronDown />
          </strong>
          <small>{t.project || host.machine}</small>
        </button>
        <button className="tap" aria-label="대화 정보" onClick={() => open({ kind: 'info' })}>
          <Ellipsis />
        </button>
      </header>
      <div
        ref={scroll}
        className="transcript content"
        onScroll={locate}
        onTouchMove={() => {
          if (input.current === document.activeElement) input.current?.blur()
        }}
      >
        <div className="turns" ref={end}>
          {state.earlier && limit < 200 && (
            <button
              className="earlier"
              onClick={() => {
                const head = scroll.current?.querySelector('article')
                if (head) anchor.current = { id: head.id, offset: head.getBoundingClientRect().top }
                expand(Math.min(200, limit + 40))
              }}
            >
              이전 메시지 보기
            </button>
          )}
          {!runs.length && (
            <div className="intro">
              <h2>{title}</h2>
              <p>{t.role || t.project}</p>
            </div>
          )}
          {runs.map((r) => (
            <VisualContext.Provider
              key={r.id}
              value={{
                draft: locked ? undefined : addSelection,
                image: host.sample
                  ? undefined
                  : async (source) => visualPng(await native('visual', { run: r.id, source }, host.id)),
              }}
            >
              <Result turn={r} interactive={state.intelligence} live={live} read={read} open={open} />
            </VisualContext.Provider>
          ))}
        </div>
      </div>
      <footer className="compose-zone">
        {away && (
          <button className="tap latest" aria-label="최신 메시지로 이동" onClick={jump}>
            <ArrowDown />
          </button>
        )}
        {!panel && warning}
        {status && (
          <div className="capsule" data-attention={!!(next || waiting)}>
            <button
              onClick={() =>
                open(next ? { kind: 'approval', turn: next } : { kind: running ? 'activity' : 'queue' })
              }
            >
              <Status className={!next && !waiting && running ? 'spin' : ''} />
              {status}
              {!next && running && <Timer since={running.started ?? running.created} />}
              {!running && !next && queued.length > 0 && queued.length}
            </button>
            {tasks.length > 0 && (
              <button
                onClick={() => open({ kind: 'activity' })}
                aria-label={'작업 목록 ' + taskProgress(tasks)}
              >
                <ListChecks />
                {taskProgress(tasks)}
              </button>
            )}
            {queued.length > 0 && (running || next) && (
              <button onClick={() => open({ kind: 'queue' })} aria-label={'전송 대기 ' + queued.length}>
                <Clock3 />
                {queued.length}
              </button>
            )}
          </div>
        )}
        {t.paused || state.mode === 'offline' ? (
          <p className="status-note">{t.paused ? '일시 정지' : '관리 전용 모드'}</p>
        ) : (
          <form onSubmit={submit}>
            {targets && (
              <button className="recipient" type="button" onClick={() => open({ kind: 'recipients' })}>
                <Users />
                {targets.error || targets.bots.map(botLabel).join(', ')}
                <ChevronDown />
              </button>
            )}
            {draft.uncertain && (
              <small>전송 기록을 확인하세요. 같은 메시지를 다시 보내도 중복 실행되지 않습니다.</small>
            )}
            <div className="compose">
              <textarea
                ref={input}
                rows={1}
                maxLength={messageLimit}
                value={draft.text}
                onChange={(e) => edit({ ...empty(), text: e.target.value })}
                placeholder={running ? '다음 메시지' : '메시지'}
                aria-label="메시지"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && e.metaKey && !e.nativeEvent.isComposing) {
                    e.preventDefault()
                    e.currentTarget.form?.requestSubmit()
                  }
                }}
              />
              {running && !draft.text && (
                <button
                  type="button"
                  className="send"
                  aria-label="실행 중단"
                  onClick={() => open({ kind: 'stop', turn: running })}
                >
                  <Square fill="currentColor" />
                </button>
              )}
              {(!running || draft.text) && (
                <button
                  type="submit"
                  className="send"
                  disabled={locked || !draft.text.trim() || !!targets?.error}
                  aria-label={t.approve ? '승인 요청' : running || queued.length ? '대기열에 추가' : '보내기'}
                  onMouseDown={(e) => e.preventDefault()}
                >
                  {busy ? (
                    <LoaderCircle className="spin" />
                  ) : t.approve ? (
                    <ShieldCheck />
                  ) : running || queued.length ? (
                    <SendHorizontal />
                  ) : (
                    <ArrowUp />
                  )}
                </button>
              )}
            </div>
          </form>
        )}
      </footer>
      {panel && (
        <Sheet
          title={
            approval
              ? '승인 요청 검토'
              : stopping
                ? '실행 중단'
                : panel.kind === 'switch'
                  ? '대화 전환'
                  : panel.kind === 'recipients'
                    ? '받는 봇'
                    : panel.kind === 'info'
                      ? '대화 정보'
                      : panel.kind === 'queue'
                        ? '전송 대기'
                        : '작업 진행'
          }
          close={close}
          locked={busy}
        >
          {warning}
          {approval && (
            <>
              <h3>{title}</h3>
              <p className="copy">{approval.prompt}</p>
              {!valid ? (
                <p>이미 처리했거나 변경된 요청입니다.</p>
              ) : !approval.reviewable ? (
                <p>이 요청은 호스트에서 확인하세요.</p>
              ) : (
                <>
                  <p className="muted">
                    {t.project && t.project + ' · '}
                    {state.mode === 'preview'
                      ? '미리보기 · 외부 도구 없음'
                      : '코딩 도구: ' + (t.tools.join(', ') || '없음')}
                  </p>
                  {approval.context && (
                    <details>
                      <summary>적용 지침과 작업 위치</summary>
                      <pre>{approval.context}</pre>
                    </details>
                  )}
                  <div className="actions">
                    <button
                      className="secondary"
                      disabled={!online || busy}
                      onClick={() =>
                        void action({
                          type: 'run.review',
                          id: approval.id,
                          revision: approval.revision,
                          decision: 'reject',
                        })
                      }
                    >
                      거절
                    </button>
                    <button
                      className="primary"
                      disabled={locked}
                      onClick={() =>
                        void action({
                          type: 'run.review',
                          id: approval.id,
                          revision: approval.revision,
                          decision: 'approve',
                        })
                      }
                    >
                      승인 후 실행
                    </button>
                  </div>
                </>
              )}
            </>
          )}
          {stopping && (
            <>
              <p className="copy">{stopping.prompt}</p>
              <button
                className="primary warn full"
                disabled={!online || busy || running?.id !== stopping.id}
                onClick={() => void action({ type: 'run.cancel', id: stopping.id })}
              >
                실행 중단
              </button>
            </>
          )}
          {panel.kind === 'switch' && (
            <Chats
              {...{ state, pins, pin, query, search }}
              open={(dest) => {
                close()
                if (dest.thread !== t.id) switchTo(dest)
              }}
            />
          )}
          {panel.kind === 'recipients' && targets && (
            <>
              <button
                className="option"
                aria-pressed={!targets.directed}
                onClick={() => edit({ ...empty(), text: toggleRecipient(draft.text, members) })}
              >
                <span>모든 참여 봇</span>
                {!targets.directed && <Check />}
              </button>
              {members.map((bot) => {
                const selected = targets.directed && targets.bots.some((b) => b.id === bot.id)
                return (
                  <button
                    key={bot.id}
                    className="option"
                    disabled={!!bot.paused && !selected}
                    aria-pressed={selected}
                    onClick={() => {
                      if (!selected || targets.bots.length > 1)
                        edit({ ...empty(), text: toggleRecipient(draft.text, members, bot) })
                    }}
                  >
                    <span>{botLabel(bot)}</span>
                    {selected && <Check />}
                  </button>
                )
              })}
              <button className="primary full" onClick={close}>
                완료
              </button>
            </>
          )}
          {panel.kind === 'info' && (
            <>
              <h3>{title}</h3>
              <p>
                {t.project || host.machine} · {t.engine}
              </p>
              <p>{t.tools.join(', ')}</p>
              <button
                className="option"
                onClick={() => {
                  pin(t.id)
                  close()
                }}
              >
                {pinned ? <PinOff /> : <Pin />}
                {pinned ? '고정 해제' : '대화 고정'}
              </button>
              {runs.length > 0 && (
                <button
                  className="option"
                  onClick={() => {
                    close()
                    edit({ ...empty(), text: runs.at(-1)!.prompt })
                  }}
                  disabled={!!draft.text}
                >
                  <ClipboardPenLine />
                  마지막 요청 다시 쓰기
                </button>
              )}
            </>
          )}
          {panel.kind === 'queue' && (
            <>
              {!queued.length && <p>대기 중인 메시지가 없습니다.</p>}
              {queued.map((r, i) => (
                <div className="queued" key={r.id}>
                  <b>{i + 1}</b>
                  <span>{r.prompt}</span>
                  <small>{r.held ? '전송 보류' : shortTime(r.created)}</small>
                </div>
              ))}
            </>
          )}
          {panel.kind === 'activity' && (
            <>
              {waiting && <p>호스트에서 질문에 답하세요.</p>}
              {running ? (
                <>
                  <h3>{running.title || title}</h3>
                  <p className="copy">{running.prompt}</p>
                </>
              ) : (
                <p>실행이 끝났습니다.</p>
              )}
              {tasks.length > 0 && <TaskDock tasks={tasks} />}
              {current && <ToolProgress live={current} />}
              {running && (
                <button className="option danger" onClick={() => open({ kind: 'stop', turn: running })}>
                  <Square />
                  실행 중단
                  <ChevronRight />
                </button>
              )}
            </>
          )}
        </Sheet>
      )}
    </>
  )
}
