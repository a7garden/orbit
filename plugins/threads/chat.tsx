import { measureEdges } from '../../web/scrollbars.ts'
import { TaskDock } from '../../web/task-dock.tsx'
import { readTasks, type Task } from '../../shared/tasks.ts'
import { requestedSurface, useDevice } from '../../web/preferences.ts'
import { forThread } from '../../shared/preferences.ts'
import { RoomEmpty, RoomHeader, useRecipients } from '../../web/rooms.tsx'
import { useComposer } from '../../web/pi-controls.tsx'
import { OfferCard } from '../bots/team.tsx'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  CalendarClock,
  Clock3,
  Folder,
  Monitor,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
  Square,
} from 'lucide-react'
import { active, type Thread } from '../../shared/model.ts'
import { Avatar, Empty, Icon, Review, Time, useOrbit } from '../../web/ui.tsx'
import { AppAnswer } from '../records/preview.tsx'
import { Working } from '../../web/reply.tsx'
import { Phase } from '../activity/operations.tsx'

// Drafts never leave this window.
type Draft = { text: string; nativeApp: string | null; request: ReturnType<typeof crypto.randomUUID> }
const drafts = new Map<string, Draft>()
export const hasDrafts = () => drafts.size > 0
export function subscribeDrafts(notify: () => void) {
  window.addEventListener('orbit-drafts', notify)
  return () => window.removeEventListener('orbit-drafts', notify)
}

export function Chat({ thread: t }: { thread: Thread }) {
  const { state, execute, edit, busy, go, earlier, focus, passive } = useOrbit()
  const device = useDevice()
  const [branch, setBranch] = useState('')
  useEffect(() => {
    if (!device.folder || !t.project) return
    const project = t.project
    const controller = new AbortController()
    function refresh() {
      void fetch('/api/project-branch?' + new URLSearchParams({ id: project }), {
        signal: controller.signal,
        headers: { 'X-Orbit-Client': '1' },
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => setBranch(data?.branch ?? ''))
        .catch(() => {})
    }
    refresh()
    window.addEventListener('focus', refresh)
    return () => {
      controller.abort()
      window.removeEventListener('focus', refresh)
    }
  }, [device.folder, t.project])
  const allowed = forThread(state, t)
  const nativeReady =
    allowed.computer === 'agent'
      ? state.tools?.geist?.includes(allowed.engine)
      : allowed.computer === 'cua' && state.tools?.cuaReady
  const [behind, setBehind] = useState(false)
  const [newer, notify] = useState(false)
  const rows = state.runs.filter(
    (r) => r.thread === t.id && r.phase !== 'approval' && (r.phase !== 'rejected' || r.id === focus),
  )
  const awaiting = state.runs.filter((r) => r.thread === t.id && r.phase === 'approval')
  const [draft, set] = useState(() => drafts.get(t.id)?.text || '')
  const [nativeApp, setNative] = useState<string | null>(() => drafts.get(t.id)?.nativeApp ?? null)
  const request = useRef(drafts.get(t.id)?.request ?? crypto.randomUUID())
  useLayoutEffect(() => {
    if (draft || nativeApp !== null) drafts.set(t.id, { text: draft, nativeApp, request: request.current })
    else drafts.delete(t.id)
    window.dispatchEvent(new Event('orbit-drafts'))
  }, [t.id, draft, nativeApp])
  const scroll = useRef<HTMLDivElement>(null)
  const sticky = useRef(true)
  const changed = useRef('')
  const position = useRef<{ height: number; top: number; count: number } | null>(null)
  const first = useRef(true)
  const targeted = focus && rows.some((r) => r.id === focus)
  useLayoutEffect(() => {
    const reveal = () => {
      const turn = scroll.current?.querySelector<HTMLElement>('[data-turn="' + focus + '"]')
      if (turn) {
        sticky.current = false
        turn.scrollIntoView({ block: 'center' })
        turn.focus({ preventScroll: true })
      }
    }
    if (targeted) reveal()
    window.addEventListener('orbit-refocus', reveal)
    return () => window.removeEventListener('orbit-refocus', reveal)
  }, [targeted, focus])
  const input = useRef<HTMLTextAreaElement>(null)
  const disabled = !!t.paused || state.mode === 'offline'
  const nativeMissing = nativeApp !== null && (!nativeApp.trim() || !nativeReady)
  function toggleNative() {
    setNative(nativeApp === null ? '' : null)
    request.current = crypto.randomUUID()
  }
  function suggest(text: string) {
    if (draft) return
    request.current = crypto.randomUUID()
    set(text)
    input.current?.focus()
  }
  const last = rows.at(-1)
  const followUp =
    device.suggestions &&
    !draft &&
    !disabled &&
    nativeApp === null &&
    !awaiting.length &&
    last?.phase === 'done' &&
    last.result &&
    !last.automation &&
    !last.speaker &&
    !last.offers?.some((o) => o.status === 'pending') &&
    !last.result.includes('```orbit-')
      ? nextMessage(last.result)
      : ''
  const activeRun = rows.find((r) => active(r.phase))
  const [plan, setPlan] = useState<{ id: string; tasks: Task[] }>()
  const latest = activeRun ?? last
  const finalTasks = latest?.result ? readTasks(latest.result) : []
  const snapshot = plan?.id === latest?.id ? plan?.tasks : undefined
  const finished = snapshot?.every((task) => task.status === 'done' || task.status === 'skipped')
  const tasks = finalTasks.length ? finalTasks : latest?.phase === 'done' && !finished ? [] : (snapshot ?? [])
  const room = t.kind === 'room'
  const round = room ? (activeRun ?? rows.find((r) => r.phase === 'queued'))?.round_id : null
  useLayoutEffect(() => {
    if (passive) return
    function add(e: Event) {
      const value = (e as CustomEvent).detail
      if (typeof value !== 'string' || disabled || !input.current) return
      replace((draft ? draft + '\n' : '') + '선택: ' + value)
    }
    window.addEventListener('orbit-answer', add)
    return () => window.removeEventListener('orbit-answer', add)
  }, [draft, disabled, passive])
  function replace(text: string) {
    set(text)
    request.current = crypto.randomUUID()
    input.current?.focus()
  }
  const controls = useComposer(t, draft, replace, disabled)
  const audience = useRecipients(t, draft, replace, disabled)

  useLayoutEffect(() => {
    const view = scroll.current
    if (!view) return
    const paginating = !!position.current
    if (position.current && rows.length !== position.current.count) {
      view.scrollTop = position.current.top + view.scrollHeight - position.current.height
      position.current = null
    }
    const follow = () => {
      if (!view.clientHeight) return
      if (sticky.current) view.scrollTop = view.scrollHeight
      const away = measureEdges(view) >= 6
      setBehind(away)
      if (!away) notify(false)
    }
    const revision = last ? last.id + ':' + last.phase : ''
    if (!first.current && !paginating && changed.current !== revision) {
      if (device.follow === 'always') sticky.current = true
      if (!sticky.current) notify(true)
    }
    changed.current = revision
    first.current = false
    const observer = new ResizeObserver(follow)
    observer.observe(view)
    for (const child of view.children) observer.observe(child)
    follow()
    if (device.follow === 'never') sticky.current = false
    return () => observer.disconnect()
  }, [rows.length, last?.id, last?.phase, activeRun?.id, device.follow])
  async function send() {
    if (!draft.trim() || disabled || busy || nativeMissing) return
    if (controls.submit()) return
    if (audience.error) return
    const sent = request.current
    const id = await execute({
      type: 'message.send',
      thread: t.id,
      prompt: draft,
      ...audience.fields,
      request: request.current,
      nativeApp: nativeApp?.trim(),
    })
    if (id) {
      if (drafts.get(t.id)?.request === sent) {
        drafts.delete(t.id)
        window.dispatchEvent(new Event('orbit-drafts'))
      }
      if (request.current !== sent || !input.current?.isConnected) return
      if (nativeApp || allowed.approve) {
        setNative(null)
        edit({ kind: 'run', id })
      }
      set((current) => (current === draft ? '' : current))
      request.current = crypto.randomUUID()
      if (device.jump && scroll.current) {
        sticky.current = device.follow !== 'never'
        scroll.current.scrollTop = scroll.current.scrollHeight
        notify(false)
      }
      input.current?.focus()
    }
  }
  return (
    <section className="chat">
      {room && <RoomHeader room={t} />}
      <div
        ref={scroll}
        className="transcript"
        tabIndex={-1}
        aria-label="대화 내역"
        onScroll={(e) => {
          const v = e.currentTarget
          const end = measureEdges(v) < 6
          setBehind(!end)
          sticky.current = device.follow !== 'never' && end
          if (end) notify(false)
        }}
      >
        {state.earlier && (
          <button
            className="plain more"
            onClick={() => {
              const view = scroll.current
              if (view)
                position.current = { height: view.scrollHeight, top: view.scrollTop, count: rows.length }
              sticky.current = false
              earlier()
            }}
          >
            이전 대화 더 보기
          </button>
        )}
        {rows.length || awaiting.length ? (
          <div className="messages">
            {rows.map((r, i) => {
              const bot = r.speaker ? (state.threads.find((b) => b.id === r.speaker) ?? t) : t
              const sameQuestion = !!r.round_id && rows[i - 1]?.round_id === r.round_id
              return (
                <div
                  className={
                    'turn' + (sameQuestion ? ' next-speaker' : '') + (r.id === focus ? ' found-turn' : '')
                  }
                  key={r.id}
                  data-turn={r.id}
                  tabIndex={-1}
                >
                  {r.automation ? (
                    <button className="inline-event plain" onClick={() => edit({ kind: 'run', id: r.id })}>
                      <Clock3 />
                      {r.title}
                      <Time at={r.created} />
                      <Phase run={r} />
                    </button>
                  ) : (
                    !sameQuestion && <p className="bubble copy">{r.prompt}</p>
                  )}
                  {(r.result || r.phase === 'running' || r.phase === 'starting') && (
                    <div className="message">
                      <div className="line">
                        <Avatar thread={bot} />
                        <b>{r.speaker_name ?? t.name}</b>
                        <Time at={r.finished ?? r.created} />
                        {r.phase === 'done' &&
                          !room &&
                          !t.archived &&
                          state.mode !== 'offline' &&
                          (r.depth ?? 0) < (state.policy?.delegation ?? 1) &&
                          state.threads.some(
                            (bot) =>
                              bot.id !== t.id &&
                              bot.kind === 'staff' &&
                              bot.project === t.project &&
                              !bot.archived &&
                              !bot.paused,
                          ) && (
                            <button
                              className="plain handoff"
                              onClick={() => edit({ kind: 'delegate', run: r })}
                            >
                              위임
                            </button>
                          )}
                      </div>
                      {r.result ? (
                        r.phase === 'done' ? (
                          <>
                            <AppAnswer
                              text={r.result}
                              thread={t}
                              interactive={state.intelligence !== false}
                              allow={
                                !r.isolated && !r.connector && !r.automation && !r.speaker && !r.native_app
                              }
                            />
                            {r.offers?.map((o) => (
                              <OfferCard key={o.id} offer={o} />
                            ))}
                          </>
                        ) : (
                          <p className="copy">{r.result}</p>
                        )
                      ) : !device.tools ? (
                        <span role="status">작업 중…</span>
                      ) : (
                        <Working
                          run={r}
                          onTasks={(tasks) => setPlan({ id: r.id, tasks })}
                          follow={() => {
                            if (sticky.current && scroll.current)
                              scroll.current.scrollTop = scroll.current.scrollHeight
                          }}
                        />
                      )}
                    </div>
                  )}
                  {r.phase === 'queued' && r.resume_at && (
                    <div className="limit-next">
                      <Clock3 />
                      {r.speaker_name && r.speaker_name + ' · '}사용 한도 대기 ·{' '}
                      {new Date(r.resume_at).toLocaleString('ko-KR')} 이어가기 예정
                      <button disabled={busy} onClick={() => void execute({ type: 'run.cancel', id: r.id })}>
                        취소
                      </button>
                    </div>
                  )}
                  {!r.automation &&
                    !(r.phase === 'queued' && r.resume_at) &&
                    !['done', 'running', 'starting'].includes(r.phase) && (
                      <button className="inline-event plain" onClick={() => edit({ kind: 'run', id: r.id })}>
                        {r.speaker && !r.result && (
                          <>
                            <Avatar thread={bot} />
                            {r.speaker_name}
                          </>
                        )}
                        <Phase run={r} />
                        <Time at={r.created} />
                      </button>
                    )}
                </div>
              )
            })}
            {awaiting.map((r) => (
              <div className="request chat-approval" key={r.id}>
                <div className="request-head">
                  <div className="line">
                    <span className="phase approval">
                      <ShieldCheck />
                      승인 대기
                    </span>
                    <b>{r.title || '실행 승인 요청'}</b>
                  </div>
                  <Time at={r.created} />
                </div>
                <p className="request-prompt copy">{r.prompt}</p>
                <Review run={r} />
              </div>
            ))}
          </div>
        ) : room ? (
          <RoomEmpty room={t} />
        ) : (
          <Empty icon={<Avatar thread={t} />} title={t.name}>
            <span className="mission-scope">
              {t.main
                ? '메인 봇 · 전용 폴더'
                : t.project
                  ? t.project + (t.kind === 'staff' ? ' · 봇' : ' · 프로젝트 대화')
                  : t.kind === 'staff'
                    ? '전담 봇 · 전용 폴더'
                    : '개인 세션 · 전용 폴더'}
            </span>
            <p className="copy">
              {t.main
                ? '목표를 바로 지시하거나 전담 봇 구성을 요청하세요.'
                : t.role ||
                  (t.project
                    ? '이 폴더의 파일과 지침을 바탕으로 작업을 시작합니다.'
                    : '독립된 세션에서 새 작업을 시작합니다.')}
            </p>
            {!disabled && !draft && (
              <div className="starter-grid">
                {!!t.main ? (
                  <>
                    <button
                      type="button"
                      className="starter-card"
                      onClick={() => suggest('시장 동향을 조사하고 출처를 정리할 봇을 만들어 줘.')}
                    >
                      <span className="starter-top">
                        <Sparkles />
                        <b>전담 봇 제안받기</b>
                        <ArrowUpRight />
                      </span>
                      <small>역할에 맞는 봇 구성안을 받아 검토 후 생성</small>
                    </button>
                    <button
                      type="button"
                      className="starter-card"
                      onClick={() => edit({ kind: 'automation', thread: t.id })}
                    >
                      <span className="starter-top">
                        <CalendarClock />
                        <b>정기 자동화 만들기</b>
                        <ArrowUpRight />
                      </span>
                      <small>매일 또는 매주 정해진 시각에 브리핑 예약</small>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="starter-card"
                      onClick={() =>
                        suggest(
                          t.project
                            ? '이 폴더의 구조와 주요 파일을 읽고 작업 전에 알아야 할 내용을 정리해 줘. 파일은 수정하지 마.'
                            : '네 역할에 맞게 어떤 업무를 맡길 수 있는지 예시 세 가지와 함께 알려줘.',
                        )
                      }
                    >
                      <span className="starter-top">
                        <Sparkles />
                        <b>{t.project ? '폴더 구조 파악' : '맡길 수 있는 일'}</b>
                        <ArrowUpRight />
                      </span>
                      <small>
                        {t.project
                          ? '파일 수정 없이 프로젝트 맥락을 먼저 정리'
                          : '이 봇에게 적합한 대표 업무 확인'}
                      </small>
                    </button>
                    {t.kind === 'staff' && !t.archived ? (
                      <button
                        type="button"
                        className="starter-card"
                        onClick={() => edit({ kind: 'automation', thread: t.id })}
                      >
                        <span className="starter-top">
                          <CalendarClock />
                          <b>정기 자동화 만들기</b>
                          <ArrowUpRight />
                        </span>
                        <small>반복 점검이나 보고를 일정에 맞춰 실행</small>
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="starter-card"
                        onClick={() =>
                          suggest(
                            '프로젝트의 기존 문서를 참고해 실행 방법과 검증 순서를 알려줘. 명령은 실행하지 마.',
                          )
                        }
                      >
                        <span className="starter-top">
                          <Sparkles />
                          <b>실행 방법 확인</b>
                          <ArrowUpRight />
                        </span>
                        <small>명령 실행 전 빌드·검증 절차를 먼저 점검</small>
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </Empty>
        )}
      </div>
      {behind && (
        <div className="latest-anchor">
          <button
            type="button"
            className="latest-button"
            aria-label={newer ? '새 메시지로 이동' : '최신 메시지로 이동'}
            title="최신 메시지로 이동"
            onClick={() => {
              const view = scroll.current
              if (!view) return
              view.focus({ preventScroll: true })
              const reduce = device.reduce || matchMedia('(prefers-reduced-motion: reduce)').matches
              view.scrollTo({ top: view.scrollHeight, behavior: reduce ? 'instant' : 'smooth' })
            }}
          >
            <ArrowDown size={16} aria-hidden />
            {newer && <span aria-hidden />}
          </button>
        </div>
      )}
      <div className="composer">
        {device.tools && latest && tasks.length > 0 && (
          <TaskDock
            key={latest.id}
            tasks={tasks.map((task) =>
              !activeRun && task.status === 'running'
                ? { ...task, status: latest.phase === 'failed' ? 'failed' : 'pending' }
                : task,
            )}
          />
        )}
        {t.archived ? (
          <div className="composer-banner">
            <span>
              {room ? '보관된 단체방입니다.' : '보관한 대화입니다.'} 복원하면 대화를 이어갈 수 있습니다.
            </span>
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                void execute(
                  room
                    ? { type: 'room.archive', id: t.id, revision: t.roomRevision!, archived: false }
                    : t.kind === 'project'
                      ? { type: 'session.archive', id: t.id, archived: false }
                      : { type: 'staff.archive', id: t.id, archived: false },
                )
              }
            >
              대화 복원
            </button>
          </div>
        ) : t.paused ? (
          <div className="composer-banner">
            <span>일시 정지된 대화입니다. 재개하면 메시지를 보낼 수 있습니다.</span>
            <button
              className="primary"
              disabled={busy}
              onClick={() => void execute({ type: 'thread.pause', id: t.id, paused: false })}
            >
              <Play />
              대화 재개
            </button>
          </div>
        ) : state.mode === 'offline' ? (
          <div className="composer-banner">
            <span>관리 전용 모드입니다. Pi를 연결하면 대화를 실행할 수 있습니다.</span>
            <button onClick={() => go('settings')}>실행 환경 보기</button>
          </div>
        ) : null}
        {followUp && !activeRun && (
          <button className="plain follow-up" title={followUp} onClick={() => suggest(followUp)}>
            ↳ {followUp}
          </button>
        )}
        <div className="editor">
          {controls.menu}
          {audience.menu}
          {nativeApp !== null && (
            <label className="native-prompt">
              <span>이번 요청에 사용할 Mac 앱 이름</span>
              <input
                autoFocus
                value={nativeApp}
                placeholder="예: 계산기"
                maxLength={60}
                onChange={(e) => {
                  setNative(e.target.value)
                  request.current = crypto.randomUUID()
                }}
              />
              <small>
                {nativeReady
                  ? '전송 후 승인하면 실행됩니다. 앱 범위는 에이전트 지침 기준입니다.'
                  : '권한을 확인할 수 없습니다. 해제 후 Mac 권한을 다시 설정하세요.'}
              </small>
            </label>
          )}
          <textarea
            aria-label="메시지"
            autoFocus={requestedSurface(t.id) === 'chat'}
            rows={1}
            spellCheck={device.spell}
            autoCorrect={device.spell ? 'on' : 'off'}
            ref={input}
            disabled={disabled}
            value={draft}
            maxLength={12000}
            placeholder={
              t.paused
                ? '일시 정지된 대화입니다'
                : state.mode === 'offline'
                  ? 'Pi 연결이 필요합니다'
                  : room
                    ? '전체에 메시지 보내기 · @로 봇 지정'
                    : t.kind === 'staff'
                      ? t.main
                        ? '메시지를 입력하세요. / 로 명령어 보기'
                        : t.name + '에게 메시지 보내기…'
                      : '메시지 보내기…'
            }
            onChange={(e) => {
              set(e.target.value)
              request.current = crypto.randomUUID()
            }}
            onKeyDown={(e) => {
              if (audience.keydown(e) || controls.keydown(e)) return
              if (
                e.key === 'Enter' &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing &&
                (device.enter || e.metaKey || e.ctrlKey)
              ) {
                e.preventDefault()
                void send()
              }
            }}
          />
          <div className="editor-tools">
            <div className="editor-context">
              {!disabled && controls.controls}
              {audience.trigger}
              {device.folder && t.project && (
                <button
                  className="plain project-link"
                  title={state.projects.find((p) => p.id === t.project)?.folder}
                  onClick={() => go('project', t.project!)}
                >
                  <Folder />
                  <span className="truncate">
                    {t.project}
                    {branch ? ' · ' + branch : ''}
                  </span>
                </button>
              )}
            </div>
            {!room &&
              state.tools?.platform !== 'win32' &&
              ((allowed.native &&
                allowed.computer !== 'off' &&
                (allowed.computer !== 'agent' || nativeReady)) ||
                nativeApp) &&
              state.mode === 'pi' &&
              !disabled && (
                <Icon
                  label={
                    nativeApp !== null
                      ? 'Mac 앱 조작 해제'
                      : nativeReady
                        ? 'Mac 앱 조작 요청'
                        : 'Mac 앱 조작 권한 설정'
                  }
                  aria-pressed={nativeApp !== null}
                  onClick={() => {
                    if (nativeApp === null && !nativeReady)
                      edit({ kind: 'permissions', enable: toggleNative })
                    else toggleNative()
                  }}
                >
                  <Monitor />
                </Icon>
              )}
            {!disabled && draft.trim() && (
              <span className="composer-hint" aria-hidden="true">
                {activeRun ? '대기열 추가 · ' : ''}
                {device.enter ? '⏎' : '⌘⏎'} 전송
              </span>
            )}
            {round && !draft ? (
              <Icon
                label="이번 질문의 답변 중단"
                className="icon stop-btn"
                disabled={busy}
                onClick={() => void execute({ type: 'room.stop', round })}
              >
                <Square />
              </Icon>
            ) : activeRun?.phase === 'running' && !draft ? (
              <Icon
                label="실행 중단"
                className="icon stop-btn"
                onClick={() => void execute({ type: 'run.cancel', id: activeRun.id })}
              >
                <Square />
              </Icon>
            ) : (
              <Icon
                label={device.enter ? '보내기 (Enter)' : '보내기 (⌘Enter)'}
                className="icon primary send"
                disabled={disabled || busy || !draft.trim() || nativeMissing || !!audience.error}
                onClick={() => void send()}
              >
                <ArrowUp />
              </Icon>
            )}
          </div>
        </div>
        {state.mode === 'preview' && <small>미리보기 · 로컬 테스트 모델</small>}
      </div>
    </section>
  )
}

export function nextMessage(answer: string) {
  if (/실패|오류|에러|failed|error/i.test(answer)) return '원인과 해결 방법을 정리해 줘.'
  if (/테스트|검증|수정|커밋|구현|작업 목록|```|test(s|ed)?\b/i.test(answer))
    return '변경 사항을 확인하는 방법을 알려 줘.'
  if (/비교|선택지|장단점|대안/.test(answer)) return '어느 쪽을 추천하는지 이유도 알려 줘.'
  if (/출처|조사|보고서/.test(answer)) return '주요 근거와 출처를 표로 정리해 줘.'
  return answer.length > 350 ? '핵심만 세 줄로 요약해 줘.' : ''
}

export function ThreadTools({ thread: t }: { thread: Thread }) {
  const { busy, execute } = useOrbit()
  if (t.archived)
    return (
      <button
        disabled={busy}
        onClick={() =>
          void execute(
            t.kind === 'room'
              ? { type: 'room.archive', id: t.id, revision: t.roomRevision!, archived: false }
              : t.kind === 'project'
                ? { type: 'session.archive', id: t.id, archived: false }
                : { type: 'staff.archive', id: t.id, archived: false },
          )
        }
      >
        {t.kind === 'room' ? '단체방 복원' : t.kind === 'project' ? '대화 복원' : '봇 복원'}
      </button>
    )
  return (
    <button
      className="plain"
      disabled={busy}
      title="대기 중인 요청과 예약을 멈춥니다. 진행 중인 실행은 별도로 중단하세요."
      onClick={() => void execute({ type: 'thread.pause', id: t.id, paused: !t.paused })}
    >
      {t.paused ? <Play /> : <Pause />}
      {t.paused ? '대화 재개' : '일시 정지'}
    </button>
  )
}
