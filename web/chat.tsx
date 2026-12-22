import { useComposer } from './pi-controls.tsx'
import { OfferCard } from './threads.tsx'
import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowUp, CalendarClock, Clock3, Folder, Monitor, Pause, Play, Square } from 'lucide-react'
import { active, type Thread } from '../shared/model.ts'
import { Avatar, Empty, Icon, Time, useOrbit } from './ui.tsx'
import { Reply, Working } from './reply.tsx'
import { Phase } from './operations.tsx'

// Drafts never leave this window.
type Draft = { text: string; nativeApp: string | null; request: ReturnType<typeof crypto.randomUUID> }
const drafts = new Map<string, Draft>()

export function Chat({ thread: t }: { thread: Thread }) {
  const { state, execute, edit, busy, go, earlier } = useOrbit()
  const rows = state.runs.filter((r) => r.thread === t.id && r.phase !== 'approval' && r.phase !== 'rejected')
  const [draft, set] = useState(() => drafts.get(t.id)?.text || '')
  const [nativeApp, setNative] = useState<string | null>(() => drafts.get(t.id)?.nativeApp ?? null)
  const request = useRef(drafts.get(t.id)?.request ?? crypto.randomUUID())
  useLayoutEffect(() => {
    if (draft || nativeApp !== null) drafts.set(t.id, { text: draft, nativeApp, request: request.current })
    else drafts.delete(t.id)
  }, [t.id, draft, nativeApp])
  const scroll = useRef<HTMLDivElement>(null)
  const sticky = useRef(true)
  const input = useRef<HTMLTextAreaElement>(null)
  const disabled = !!t.paused || state.mode === 'offline'
  const nativeMissing = nativeApp !== null && (!nativeApp.trim() || !state.tools?.cuaReady)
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
  const activeRun = rows.find((r) => active(r.phase))
  useLayoutEffect(() => {
    function add(e: Event) {
      const value = (e as CustomEvent).detail
      if (typeof value !== 'string' || disabled || !input.current) return
      replace((draft ? draft + '\n' : '') + '선택: ' + value)
    }
    window.addEventListener('orbit-answer', add)
    return () => window.removeEventListener('orbit-answer', add)
  }, [draft, disabled])
  function replace(text: string) {
    set(text)
    request.current = crypto.randomUUID()
    input.current?.focus()
  }
  const controls = useComposer(t, draft, replace, disabled)

  useLayoutEffect(() => {
    const view = scroll.current
    if (!view) return
    const follow = () => {
      if (sticky.current && view.clientHeight) view.scrollTop = view.scrollHeight
    }
    const observer = new ResizeObserver(follow)
    observer.observe(view)
    follow()
    return () => observer.disconnect()
  }, [rows.length, last?.phase, activeRun?.id])
  async function send() {
    if (!draft.trim() || disabled || busy || nativeMissing) return
    if (controls.submit()) return
    const sent = request.current
    const id = await execute({
      type: 'message.send',
      thread: t.id,
      prompt: draft,
      request: request.current,
      nativeApp: nativeApp?.trim(),
    })
    if (id) {
      if (drafts.get(t.id)?.request === sent) drafts.delete(t.id)
      if (request.current !== sent || !input.current?.isConnected) return
      if (nativeApp) {
        setNative(null)
        edit({ kind: 'run', id })
      }
      set((current) => (current === draft ? '' : current))
      request.current = crypto.randomUUID()
      sticky.current = true
      input.current?.focus()
    }
  }
  return (
    <section className="chat">
      <div
        ref={scroll}
        className="transcript"
        onScroll={(e) => {
          const v = e.currentTarget
          sticky.current = v.scrollHeight - v.scrollTop - v.clientHeight < 80
        }}
      >
        {state.earlier && (
          <button
            className="plain more"
            onClick={() => {
              sticky.current = false
              earlier()
            }}
          >
            이전 대화 더 보기
          </button>
        )}
        {rows.length ? (
          <div className="messages">
            {rows.map((r) => (
              <div className="turn" key={r.id}>
                {r.automation ? (
                  <button className="inline-event plain" onClick={() => edit({ kind: 'run', id: r.id })}>
                    <Clock3 />
                    {r.title}
                    <Time at={r.created} />
                    <Phase run={r} />
                  </button>
                ) : (
                  <p className="bubble copy">{r.prompt}</p>
                )}
                {(r.result || r.phase === 'running' || r.phase === 'starting') && (
                  <div className="message">
                    <div className="line">
                      <Avatar thread={t} />
                      <b>{t.name}</b>
                      <Time at={r.finished ?? r.created} />
                    </div>
                    {r.result ? (
                      r.phase === 'done' ? (
                        <>
                          <Reply text={r.result} interactive={state.intelligence !== false} />
                          {r.offers?.map((o) => (
                            <OfferCard key={o.id} offer={o} />
                          ))}
                        </>
                      ) : (
                        <p className="copy">{r.result}</p>
                      )
                    ) : (
                      <Working
                        run={r}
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
                    사용 한도 대기 · {new Date(r.resume_at).toLocaleString('ko-KR')} 이어가기 예정
                    <button disabled={busy} onClick={() => void execute({ type: 'run.cancel', id: r.id })}>
                      취소
                    </button>
                  </div>
                )}
                {!r.automation &&
                  !(r.phase === 'queued' && r.resume_at) &&
                  !['done', 'running', 'starting'].includes(r.phase) && (
                    <button className="inline-event plain" onClick={() => edit({ kind: 'run', id: r.id })}>
                      <Phase run={r} />
                      <Time at={r.created} />
                    </button>
                  )}
              </div>
            ))}
          </div>
        ) : (
          <Empty icon={<Avatar thread={t} />} title={t.name}>
            <p className="copy">
              {t.main
                ? '필요한 일을 말씀해 주세요. 함께 일할 봇도 대화로 만들 수 있습니다.'
                : t.role ||
                  (t.project ? '이 폴더에서 첫 작업을 시작하세요.' : '새 세션에서 대화를 시작하세요.')}
            </p>
            {!disabled && !draft && (
              <div className="suggest">
                {!!t.main ? (
                  <button onClick={() => suggest('시장 동향을 조사하고 출처를 정리할 봇을 만들어 줘.')}>
                    봇 만들기
                  </button>
                ) : (
                  <button
                    onClick={() =>
                      suggest(
                        t.project
                          ? '이 폴더의 구조와 주요 파일을 읽고 작업 전에 알아야 할 내용을 정리해 줘. 파일은 수정하지 마.'
                          : '네 역할에 맞게 어떤 업무를 맡길 수 있는지 예시 세 가지와 함께 알려줘.',
                      )
                    }
                  >
                    {t.project ? '폴더 구조 파악' : '맡길 수 있는 일'}
                  </button>
                )}
                {t.kind === 'staff' && !t.archived ? (
                  <button onClick={() => edit({ kind: 'automation', thread: t.id })}>
                    <CalendarClock />
                    자동화 만들기
                  </button>
                ) : (
                  <button
                    onClick={() =>
                      suggest(
                        '프로젝트의 기존 문서를 참고해 실행 방법과 검증 순서를 알려줘. 명령은 실행하지 마.',
                      )
                    }
                  >
                    실행 방법 확인
                  </button>
                )}
              </div>
            )}
          </Empty>
        )}
      </div>
      <div className="composer">
        {t.archived ? (
          <div className="composer-banner">
            <span>보관된 봇입니다. 복원하면 대화를 이어갈 수 있습니다.</span>
            <button
              className="primary"
              disabled={busy}
              onClick={() => void execute({ type: 'staff.archive', id: t.id, archived: false })}
            >
              봇 복원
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
        <div className="editor">
          {controls.menu}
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
                {state.tools?.cuaReady
                  ? '전송 후 승인하면 실행됩니다. 앱 범위는 Pi 지침 기준입니다.'
                  : '권한을 확인할 수 없습니다. 해제 후 Mac 권한을 다시 설정하세요.'}
              </small>
            </label>
          )}
          <textarea
            aria-label="메시지"
            rows={2}
            ref={input}
            disabled={disabled}
            value={draft}
            maxLength={12000}
            placeholder={
              t.paused
                ? '일시 정지된 대화입니다'
                : state.mode === 'offline'
                  ? 'Pi 연결이 필요합니다'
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
              if (controls.keydown(e)) return
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                void send()
              }
            }}
          />
          <div className="editor-tools">
            <div className="editor-context">
              {!disabled && controls.controls}
              {t.project && (
                <button className="plain project-link" onClick={() => go('project', t.project!)}>
                  <Folder />
                  <span className="truncate">{t.project}</span>
                </button>
              )}
            </div>
            {(state.mode === 'pi' || state.mode === 'roam') && !disabled && (
              <Icon
                label={
                  nativeApp !== null
                    ? 'Mac 앱 조작 해제'
                    : state.tools?.cuaReady
                      ? 'Mac 앱 조작 요청'
                      : 'Mac 앱 조작 권한 설정'
                }
                aria-pressed={nativeApp !== null}
                onClick={() => {
                  if (nativeApp === null && !state.tools?.cuaReady)
                    edit({ kind: 'permissions', enable: toggleNative })
                  else toggleNative()
                }}
              >
                <Monitor />
              </Icon>
            )}
            {t.kind === 'staff' && !t.archived && (
              <Icon label="자동화 만들기" onClick={() => edit({ kind: 'automation', thread: t.id })}>
                <CalendarClock />
              </Icon>
            )}
            {activeRun?.phase === 'running' && !draft ? (
              <Icon
                label="실행 중단"
                className="icon stop-btn"
                onClick={() => void execute({ type: 'run.cancel', id: activeRun.id })}
              >
                <Square />
              </Icon>
            ) : (
              <Icon
                label="보내기 (Enter)"
                className="icon primary send"
                disabled={disabled || busy || !draft.trim() || nativeMissing}
                onClick={() => void send()}
              >
                <ArrowUp />
              </Icon>
            )}
          </div>
        </div>
        {(state.mode === 'preview' || activeRun) && (
          <small>
            {state.mode === 'preview'
              ? '미리보기 · 로컬 테스트 모델만 응답합니다.'
              : '실행 중 보낸 메시지는 순서대로 처리됩니다.'}
          </small>
        )}
      </div>
    </section>
  )
}

export function ThreadTools({ thread: t }: { thread: Thread }) {
  const { busy, execute } = useOrbit()
  if (t.archived)
    return (
      <button
        disabled={busy}
        onClick={() => void execute({ type: 'staff.archive', id: t.id, archived: false })}
      >
        봇 복원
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
