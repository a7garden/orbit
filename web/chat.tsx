import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowUp,
  CalendarClock,
  Clock3,
  Folder,
  Globe,
  Monitor,
  MessageSquare,
  Pause,
  Play,
  Settings2,
  Square,
  SquareTerminal,
} from 'lucide-react'
import { active, type Thread } from '../shared/model.ts'
import { Avatar, Empty, Icon, Time, useOrbit } from './ui.tsx'
import { Browser } from './browser.tsx'
import { Phase } from './operations.tsx'

const Console = lazy(() => import('./console.tsx'))

export function Chat({ thread: t }: { thread: Thread }) {
  const { state, execute, edit, busy, go, earlier } = useOrbit()
  const rows = state.runs.filter((r) => r.thread === t.id && r.phase !== 'approval' && r.phase !== 'rejected')
  const [draft, set] = useState('')
  const [nativeApp, setNative] = useState<string | null>(null)
  const [terminal, showTerminal] = useState(false)
  const [browser, showBrowser] = useState(false)
  const [minimized, minimize] = useState(false)
  const request = useRef(crypto.randomUUID())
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
    const view = scroll.current
    if (view && sticky.current) view.scrollTop = view.scrollHeight
  }, [rows.length, last?.phase, activeRun?.id])
  async function send() {
    if (!draft.trim() || disabled || busy || nativeMissing) return
    const id = await execute({
      type: 'message.send',
      thread: t.id,
      prompt: draft,
      request: request.current,
      nativeApp: nativeApp?.trim(),
    })
    if (id) {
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
    <div className={'desk' + (browser ? ' split' : '') + (minimized ? ' minimized' : '')}>
      <section className="chat">
        <div className="chat-mode">
          <button aria-pressed={!terminal} onClick={() => showTerminal(false)}>
            <MessageSquare />
            채팅
          </button>
          <button aria-pressed={terminal} onClick={() => showTerminal(true)}>
            <SquareTerminal />
            터미널
          </button>
          <button
            disabled={!!t.archived}
            className="browser-toggle"
            aria-pressed={browser}
            onClick={() => {
              if (minimized) minimize(false)
              else showBrowser(!browser)
            }}
          >
            <Globe />
            {minimized ? '브라우저 열기' : '브라우저'}
          </button>
        </div>
        {terminal ? (
          <Suspense fallback={null}>
            <Console id={t.id} />
          </Suspense>
        ) : (
          <>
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
                        <button
                          className="inline-event plain"
                          onClick={() => edit({ kind: 'run', id: r.id })}
                        >
                          <Clock3 />
                          {r.title}
                          <Time at={r.created} />
                          <Phase run={r} />
                        </button>
                      ) : (
                        <p className="bubble copy">{r.prompt}</p>
                      )}
                      {r.result && (
                        <div className="message">
                          <div className="line">
                            <Avatar thread={t} />
                            <b>{t.name}</b>
                            <Time at={r.finished ?? r.created} />
                          </div>
                          <p className="copy">{r.result}</p>
                        </div>
                      )}
                      {!r.automation && r.phase !== 'done' && (
                        <button
                          className="inline-event plain"
                          onClick={() => edit({ kind: 'run', id: r.id })}
                        >
                          <Phase run={r} />
                          <Time at={r.created} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <Empty icon={t.kind === 'staff' ? <Avatar thread={t} /> : <MessageSquare />} title={t.name}>
                  <p className="copy">{t.role || '이 폴더에서 첫 작업을 시작하세요.'}</p>
                  {!disabled && !draft && (
                    <div className="suggest">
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
              <div className="editor">
                {nativeApp !== null && (
                  <label>
                    이번 요청에 사용할 Mac 앱 이름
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
                        ? '보낸 뒤 승인해야 실행됩니다. 앱 범위는 Pi 지침이며 운영체제 수준의 격리는 아닙니다.'
                        : '권한을 확인할 수 없습니다. Mac 앱 조작을 해제한 뒤 다시 설정하세요.'}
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
                      ? '일시 정지된 대화입니다.'
                      : state.mode === 'offline'
                        ? 'Pi 연결이 필요합니다.'
                        : t.name + '에게 메시지 보내기'
                  }
                  onChange={(e) => {
                    set(e.target.value)
                    request.current = crypto.randomUUID()
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      void send()
                    }
                  }}
                />
                <div className="editor-tools">
                  {t.project ? (
                    <button className="plain project-link" onClick={() => go('project', t.project!)}>
                      <Folder />
                      {t.project}
                    </button>
                  ) : (
                    <span className="line">
                      <Folder />
                      직원 전용 폴더
                    </span>
                  )}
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
                    <Icon
                      label="이 직원의 자동화 만들기"
                      onClick={() => edit({ kind: 'automation', thread: t.id })}
                    >
                      <CalendarClock />
                    </Icon>
                  )}
                  {activeRun?.phase === 'running' && !draft ? (
                    <Icon
                      label="실행 중단"
                      onClick={() => void execute({ type: 'run.cancel', id: activeRun.id })}
                    >
                      <Square />
                    </Icon>
                  ) : (
                    <Icon
                      label="보내기"
                      className="icon primary send"
                      disabled={disabled || busy || !draft.trim() || nativeMissing}
                      onClick={() => void send()}
                    >
                      <ArrowUp />
                    </Icon>
                  )}
                </div>
              </div>
              <small>
                {state.mode === 'preview'
                  ? '미리보기 · 로컬 테스트 모델만 응답합니다.'
                  : activeRun
                    ? '실행 중에 보낸 메시지는 순서대로 처리됩니다.'
                    : 'Enter 전송 · Shift + Enter 줄바꿈'}
              </small>
            </div>
          </>
        )}
      </section>
      {browser && (
        <Browser
          thread={t.id}
          hide={() => minimize(true)}
          close={() => {
            showBrowser(false)
            minimize(false)
          }}
        />
      )}
    </div>
  )
}

export function ThreadTools({ thread: t }: { thread: Thread }) {
  const { busy, execute, edit } = useOrbit()
  if (t.archived)
    return (
      <button
        disabled={busy}
        onClick={() => void execute({ type: 'staff.archive', id: t.id, archived: false })}
      >
        직원 복원
      </button>
    )
  return (
    <>
      <button
        className="plain"
        disabled={busy}
        title="대기 중인 요청과 예약을 멈춥니다. 진행 중인 실행은 별도로 중단하세요."
        onClick={() => void execute({ type: 'thread.pause', id: t.id, paused: !t.paused })}
      >
        {t.paused ? <Play /> : <Pause />}
        {t.paused ? '재개' : '일시 정지'}
      </button>
      {t.kind === 'staff' && (
        <Icon label="직원 설정" onClick={() => edit({ kind: 'staff', staff: t })}>
          <Settings2 />
        </Icon>
      )}
    </>
  )
}
