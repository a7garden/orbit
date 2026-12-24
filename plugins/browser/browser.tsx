import { useEffect, useRef, useState, type MouseEvent } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Globe,
  LoaderCircle,
  MousePointer2,
  Plus,
  Power,
  RotateCw,
  Search,
  X,
} from 'lucide-react'
import type { BrowserInput, BrowserState } from '../../shared/browser.ts'
import { Icon, useOrbit } from '../../web/ui.tsx'
import { address } from '../../shared/browser.ts'
import { useDevice } from '../../web/preferences.ts'
import { forThread } from '../../shared/preferences.ts'
import { openMenu } from '../../web/context-menu.tsx'
import { takeLink } from '../../web/links.tsx'

export function Browser({
  thread,
  close,
  manualOnly,
}: {
  thread: string
  close: () => void
  manualOnly?: boolean
}) {
  const device = useDevice()
  const view = useOrbit().state
  const owner = view.threads.find((t) => t.id === thread)
  const grants = owner ? forThread(view, owner) : undefined
  const [state, update] = useState<BrowserState>()
  const [url, edit] = useState('')
  const [error, warn] = useState('')
  const [confirm, ask] = useState(false)
  const image = useRef<HTMLImageElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const [finding, find] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  function lookup(previous = false) {
    const query = field.current?.value
    if (query) send({ action: 'find', query, previous })
  }
  const bar = useRef<HTMLInputElement>(null)
  const channel = useRef<WebSocket | null>(null)
  function send(event: BrowserInput) {
    const socket = channel.current
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(event))
  }
  useEffect(() => {
    const ws = new WebSocket('/api/browser/' + thread)
    channel.current = ws
    let frame: string | undefined
    const el = image.current!
    let started = false
    const fit = () => {
      if (!started || !el.clientWidth || !el.clientHeight) return
      // Desktop Chrome keeps a minimum backing width even for narrow emulations.
      // Scale both axes together so the frame and coordinates remain aligned.
      const scale = Math.min(
        1920 / el.clientWidth,
        1440 / el.clientHeight,
        Math.max(1 / device.browserZoom, 500 / el.clientWidth, 240 / el.clientHeight),
      )
      send({
        action: 'size',
        width: Math.max(300, Math.round(el.clientWidth * scale)),
        height: Math.max(200, Math.round(el.clientHeight * scale)),
      })
    }
    function navigate(home?: string) {
      const link = takeLink(thread)
      const url = link ?? home
      if (url) {
        send({ action: 'take' })
        send({ action: link && device.backgroundLink ? 'background' : 'navigate', url })
      }
    }
    const link = (e: Event) => {
      if (started && (e as CustomEvent).detail === thread) navigate()
    }
    window.addEventListener('orbit-link', link)
    const view = new ResizeObserver(fit)
    view.observe(el)
    ws.onmessage = (event) => {
      if (typeof event.data === 'string') {
        const data = JSON.parse(event.data) as BrowserState
        update(data)
        const location = data.tabs[data.current]?.url
        if (document.activeElement !== bar.current) edit(location === 'about:blank' ? '' : (location ?? ''))
        if (!started) {
          started = true
          fit()
          navigate(location === 'about:blank' ? device.home : undefined)
        }
        return
      }
      if (frame) URL.revokeObjectURL(frame)
      frame = URL.createObjectURL(event.data)
      el.src = frame
    }
    ws.onclose = (e) =>
      warn(
        e.code === 1008
          ? '다른 창에서 이 브라우저를 사용 중입니다.'
          : '브라우저 연결이 종료됐습니다. Mac의 Chrome 설치를 확인한 뒤 다시 여세요.',
      )
    return () => {
      window.removeEventListener('orbit-link', link)
      view.disconnect()
      ws.onclose = null
      ws.onmessage = null
      ws.close()
      if (frame) URL.revokeObjectURL(frame)
    }
  }, [thread])
  function point(e: MouseEvent) {
    const rect = image.current!.getBoundingClientRect()
    return { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height }
  }
  const agent = state?.agent
  let origin = ''
  try {
    origin = new URL(state?.tabs[state.current]?.url ?? '').origin
  } catch {
    /* not loaded */
  }
  const denied = !grants?.browser || grants.blockedSites.includes(origin)
  return (
    <section
      className="browser-panel"
      aria-label="브라우저 패널"
      onContextMenu={(e) => {
        if (!state || agent || e.target instanceof HTMLInputElement) return
        const current = state.tabs[state.current]?.url
        openMenu(e.nativeEvent, [
          ['뒤로', () => send({ action: 'back' })],
          ['앞으로', () => send({ action: 'forward' })],
          ['새로고침', () => send({ action: 'reload' })],
          ['새 탭', () => send({ action: 'new' })],
          ...(current && current !== 'about:blank'
            ? [['주소 복사', () => navigator.clipboard.writeText(current)] as [string, () => Promise<void>]]
            : []),
        ])
      }}
      onKeyDownCapture={(e) => {
        if (!state || agent || e.nativeEvent.isComposing) return
        if (e.key === 'Escape' && finding) {
          e.preventDefault()
          e.stopPropagation()
          find(false)
          input.current?.focus()
          return
        }
        if (e.metaKey || e.ctrlKey) {
          switch (e.key.toLowerCase()) {
            case 'l':
              bar.current?.select()
              break
            case 't':
              send({ action: 'new' })
              break
            case 'r':
              send({ action: 'reload' })
              break
            case '[':
              send({ action: 'back' })
              break
            case ']':
              send({ action: 'forward' })
              break
            case 'f':
              find(true)
              field.current?.select()
              break
            default:
              return
          }
        } else if (e.altKey && ['ArrowLeft', 'ArrowRight'].includes(e.key))
          send({ action: e.key === 'ArrowLeft' ? 'back' : 'forward' })
        else return
        e.preventDefault()
        e.stopPropagation()
      }}
    >
      <div className="tabs">
        <div className="tabs-inner">
          {state?.tabs.map((tab, index) => (
            <div key={index} className={state.current === index ? 'selected' : ''}>
              <button
                disabled={agent}
                aria-label={'탭 ' + (index + 1) + ' · ' + (tab.title || '새 탭')}
                className="plain"
                onClick={() => send({ action: 'switch', index })}
              >
                <Globe />
                <span className="truncate">
                  {tab.url === 'about:blank' ? '새 탭' : tab.title || tab.url || '새 탭'}
                </span>
              </button>
              {state.tabs.length > 1 && (
                <Icon
                  label={index + 1 + '번 탭 닫기'}
                  disabled={agent}
                  onClick={() => send({ action: 'close', index })}
                >
                  <X />
                </Icon>
              )}
            </div>
          ))}
        </div>
        <Icon label="새 탭" disabled={!state || agent} onClick={() => send({ action: 'new' })}>
          <Plus />
        </Icon>
        <button type="button" className="plain browser-end" title="브라우저 세션 종료" onClick={close}>
          <Power />
          <span>세션 종료</span>
        </button>
      </div>
      <form
        className="address"
        onSubmit={(e) => {
          e.preventDefault()
          bar.current?.blur()
          if (url.trim())
            send({
              action: 'navigate',
              url: address(url, device.engine),
            })
        }}
      >
        <Icon label="뒤로" disabled={!state || agent} onClick={() => send({ action: 'back' })}>
          <ArrowLeft />
        </Icon>
        <Icon label="앞으로" disabled={!state || agent} onClick={() => send({ action: 'forward' })}>
          <ArrowRight />
        </Icon>
        <Icon label="새로고침" disabled={!state || agent} onClick={() => send({ action: 'reload' })}>
          <RotateCw />
        </Icon>
        <input
          ref={bar}
          aria-label="브라우저 주소"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          disabled={!state || agent}
          placeholder="웹 주소 또는 검색어"
          value={url}
          onFocus={(e) => e.target.select()}
          onChange={(e) => edit(e.target.value)}
        />
        <Icon label="웹 페이지에서 찾기" disabled={!state || agent} onClick={() => find(!finding)}>
          <Search />
        </Icon>
      </form>
      {finding && !agent && (
        <form
          className="panel-find"
          onSubmit={(e) => {
            e.preventDefault()
            lookup()
          }}
        >
          <input ref={field} maxLength={180} autoFocus aria-label="웹 페이지 검색어" />
          <button type="button" onClick={() => lookup(true)}>
            이전
          </button>
          <button>다음</button>
          <button
            type="button"
            onClick={() => {
              find(false)
              input.current?.focus()
            }}
          >
            닫기
          </button>
        </form>
      )}
      <div className={'screen' + (agent ? ' hands-off' : '')}>
        {!error && !state && (
          <span className="line">
            <LoaderCircle className="spin" />
            Chrome 연결 중
          </span>
        )}
        <img
          alt=""
          draggable={false}
          ref={image}
          onClick={(e) => {
            if (agent) return
            input.current?.focus({ preventScroll: true })
            send({ action: 'click', ...point(e) })
          }}
          onWheel={(e) => {
            if (!agent) send({ action: 'wheel', ...point(e), dx: e.deltaX, dy: e.deltaY })
          }}
        />
        {state?.tabs[state.current]?.url === 'about:blank' && !agent && (
          <form
            className="browser-start"
            onSubmit={(e) => {
              e.preventDefault()
              const value = String(new FormData(e.currentTarget).get('query') ?? '').trim()
              if (value) send({ action: 'navigate', url: address(value, device.engine) })
            }}
            key={state.current}
          >
            <Globe size={30} aria-hidden />
            <h2>{owner?.name} 브라우저</h2>
            <label>
              <Search aria-hidden />
              <input
                name="query"
                aria-label="새 탭 검색"
                autoComplete="off"
                placeholder={
                  { google: 'Google', naver: '네이버', duckduckgo: 'DuckDuckGo' }[device.engine] +
                  ' 검색 또는 주소 입력'
                }
              />
              <button type="submit" className="icon" aria-label="이동">
                <ArrowRight />
              </button>
            </label>
            <small>다른 대화와 로그인 정보를 공유하지 않습니다.</small>
          </form>
        )}
        <textarea
          aria-label="브라우저 키보드"
          disabled={agent}
          ref={input}
          autoComplete="off"
          spellCheck={false}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            const key =
              (e.metaKey || e.ctrlKey) && e.key === 'a'
                ? 'ControlOrMeta+a'
                : e.shiftKey && e.key === 'Tab'
                  ? 'Shift+Tab'
                  : e.key
            if (
              [
                'Enter',
                'Tab',
                'Shift+Tab',
                'Backspace',
                'Delete',
                'ArrowUp',
                'ArrowDown',
                'ArrowLeft',
                'ArrowRight',
                'Escape',
                'Home',
                'End',
                'PageUp',
                'PageDown',
                'ControlOrMeta+a',
              ].includes(key)
            ) {
              e.preventDefault()
              if (key === 'Escape') {
                bar.current?.focus()
                return
              }
              send({ action: 'key', key: key as Extract<BrowserInput, { action: 'key' }>['key'] })
            }
          }}
          onInput={(e) => {
            if ((e.nativeEvent as InputEvent).isComposing) return
            if (e.currentTarget.value) send({ action: 'type', text: e.currentTarget.value })
            e.currentTarget.value = ''
          }}
          onCompositionEnd={(e) => {
            if (e.currentTarget.value) send({ action: 'type', text: e.currentTarget.value })
            e.currentTarget.value = ''
          }}
        />
      </div>
      {error || state?.info ? (
        <div className="error" role="alert">
          {error || state?.info}
        </div>
      ) : null}
      {!error && (
        <footer className="browser-footer">
          {manualOnly ? (
            <span>단체방에서는 직접 조작만 가능합니다.</span>
          ) : denied && !agent ? (
            <span>이 대화 또는 사이트의 Pi 제어가 차단되었습니다.</span>
          ) : confirm ? (
            <>
              <span>
                이 페이지의 제목·버튼·링크 읽기와 클릭, 스크롤을 5분간 허용합니다. 페이지를 이동하면
                종료됩니다.
              </span>
              <button onClick={() => ask(false)}>취소</button>
              <button
                className="primary"
                onClick={() => {
                  ask(false)
                  send({ action: 'release' })
                }}
              >
                허용
              </button>
            </>
          ) : agent ? (
            <>
              <span>Pi 제어 허용 중 · 대화에서 작업을 요청하세요.</span>
              <button className="primary" onClick={() => send({ action: 'take' })}>
                <MousePointer2 />
                직접 조작
              </button>
            </>
          ) : (
            <>
              <span>직접 조작 · Esc로 주소창 이동</span>
              <button disabled={!state} onClick={() => ask(true)}>
                Pi에 제어 허용
              </button>
            </>
          )}
        </footer>
      )}
    </section>
  )
}
