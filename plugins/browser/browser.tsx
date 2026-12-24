import { useEffect, useRef, useState, type MouseEvent } from 'react'
import {
  MousePointer2,
  ArrowLeft,
  ArrowRight,
  Globe,
  LoaderCircle,
  Plus,
  RotateCw,
  Search,
  X,
} from 'lucide-react'
import type { BrowserInput, BrowserState } from '../../shared/browser.ts'
import { Icon, useOrbit } from '../../web/ui.tsx'
import { address, searchEngines, profileLabels } from '../../shared/browser.ts'
import { useDevice } from '../../web/preferences.ts'
import { openMenu } from '../../web/context-menu.tsx'
import { connectBrowser } from './connection.ts'
import { takeLink } from '../../web/links.tsx'

function BrowserProgress({
  message,
  pending,
  frozen,
  retry,
}: {
  message: string
  pending: boolean
  frozen: boolean
  retry: () => void
}) {
  const [phase, setPhase] = useState(0)
  useEffect(() => {
    const timers = [1000, 5000, 15000].map((ms, i) => setTimeout(() => setPhase(i + 1), ms))
    return () => timers.forEach(clearTimeout)
  }, [])
  if (pending && frozen && !phase) return null
  const label = !pending || phase >= 2 ? message : ''
  return (
    <div className="browser-progress" role={pending ? 'status' : 'alert'}>
      {pending && <LoaderCircle className="spin" size={15} aria-label={label ? undefined : message} />}
      {label && <span>{label}</span>}
      {(!pending || phase >= 3) && (
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={retry}>
          {pending ? '지금 다시 연결' : '다시 연결'}
        </button>
      )}
    </div>
  )
}

export function Browser({ thread, close }: { thread: string; close: () => void }) {
  const device = useDevice()
  const { state: view, go } = useOrbit()
  const [picking, pick] = useState(false)
  const [reference, setReference] = useState<string>()
  const pendingPick = useRef<string>(undefined)
  const owner = view.threads.find((t) => t.id === thread)
  const placeholder = searchEngines[device.engine].label + ' 검색 또는 주소 입력'
  const [state, update] = useState<BrowserState>()
  const [url, edit] = useState('')
  const [error, warn] = useState('')
  const [retrying, setRetrying] = useState(true)
  const live = !!state && !retrying && !error
  const draft = useRef(false)
  const frame = useRef<string | undefined>(undefined)
  const [attempt, retry] = useState(0)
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
  const initialized = useRef<string | null>(null)
  function send(event: BrowserInput) {
    const socket = channel.current
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(event))
  }
  useEffect(() => {
    warn('')
    setRetrying(true)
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
        send(
          link && device.backgroundLink
            ? { action: 'background', url }
            : { action: 'navigate', url, initial: !link },
        )
      }
    }
    const link = (e: Event) => {
      if (started && (e as CustomEvent).detail === thread) navigate()
    }
    window.addEventListener('orbit-link', link)
    const view = new ResizeObserver(fit)
    view.observe(el)
    const disconnect = connectBrowser(
      thread,
      (ws, data) => {
        channel.current = ws
        update(data)
        if (data.picked && data.picked.request === pendingPick.current) {
          pendingPick.current = undefined
          setReference(data.picked.path)
        }
        const location = data.tabs[data.current]?.url
        if (!draft.current) edit(location === 'about:blank' ? '' : (location ?? ''))
        if (!started) {
          started = true
          warn('')
          setRetrying(false)
          fit()
          const first = initialized.current !== thread
          initialized.current = thread
          navigate(first && location === 'about:blank' ? device.home : undefined)
        }
      },
      (blob) => {
        if (frame.current) URL.revokeObjectURL(frame.current)
        frame.current = URL.createObjectURL(blob)
        el.src = frame.current
      },
      (message, pending, clear) => {
        started = false
        channel.current = null
        warn(message)
        setRetrying(pending)
        if (clear) {
          update(undefined)
          edit('')
          draft.current = false
          find(false)
          el.removeAttribute('src')
          if (frame.current) URL.revokeObjectURL(frame.current)
          frame.current = undefined
        }
      },
    )
    return () => {
      window.removeEventListener('orbit-link', link)
      view.disconnect()
      channel.current = null
      disconnect()
    }
  }, [thread, attempt])
  useEffect(
    () => () => {
      if (frame.current) URL.revokeObjectURL(frame.current)
    },
    [],
  )
  useEffect(() => {
    pick(false)
    setReference(undefined)
    pendingPick.current = undefined
  }, [thread, live, state?.current, state?.tabs[state.current]?.url, state?.canPick])
  function point(e: MouseEvent) {
    const rect = image.current!.getBoundingClientRect()
    return { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height }
  }
  return (
    <section
      className="browser-panel"
      data-frozen={!live || undefined}
      aria-label="브라우저 패널"
      onContextMenu={(e) => {
        if (!live || e.target instanceof HTMLInputElement) return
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
        if (!live || e.nativeEvent.isComposing) return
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
        {owner?.browserProfile && owner.browserProfile !== 'private' && (
          <small>{profileLabels[owner.browserProfile]}</small>
        )}
        <div className="tabs-inner">
          {state?.tabs.map((tab, index) => (
            <div key={index} className={state.current === index ? 'selected' : ''}>
              <button
                aria-label={'탭 ' + (index + 1) + ' · ' + (tab.title || '새 탭')}
                className="plain"
                disabled={!live}
                onClick={() => send({ action: 'switch', index })}
              >
                <Globe />
                <span className="truncate">
                  {tab.url === 'about:blank' ? '새 탭' : tab.title || tab.url || '새 탭'}
                </span>
              </button>
              <Icon
                label={index + 1 + '번 탭 닫기'}
                disabled={!live}
                onClick={() => (state.tabs.length === 1 ? close() : send({ action: 'close', index }))}
              >
                <X />
              </Icon>
            </div>
          ))}
        </div>
        {owner?.kind !== 'room' && (
          <button
            type="button"
            className="plain"
            disabled={!live}
            aria-pressed={!!state?.manual}
            title="이 브라우저가 열려 있는 동안 새 에이전트 조작을 차단합니다. 진행 중인 동작이 끝난 뒤 로그인하세요."
            onClick={() => send({ action: 'manual', enabled: !state?.manual })}
          >
            {state?.manual ? '제어 재개' : '직접 로그인'}
          </button>
        )}
        <Icon label="새 탭" disabled={!live} onClick={() => send({ action: 'new' })}>
          <Plus />
        </Icon>
      </div>
      <form
        className="address"
        onSubmit={(e) => {
          e.preventDefault()
          if (!live) return
          draft.current = false
          bar.current?.blur()
          if (url.trim())
            send({
              action: 'navigate',
              url: address(url, device.engine),
            })
        }}
      >
        <Icon label="뒤로" disabled={!live} onClick={() => send({ action: 'back' })}>
          <ArrowLeft />
        </Icon>
        <Icon label="앞으로" disabled={!live} onClick={() => send({ action: 'forward' })}>
          <ArrowRight />
        </Icon>
        <Icon label="새로고침" disabled={!live} onClick={() => send({ action: 'reload' })}>
          <RotateCw />
        </Icon>
        <input
          ref={bar}
          aria-label="브라우저 주소"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          readOnly={!live}
          placeholder={placeholder}
          value={url}
          onFocus={(e) => e.target.select()}
          onBlur={() => {
            if (live) draft.current = false
          }}
          onChange={(e) => {
            draft.current = true
            edit(e.target.value)
          }}
        />
        {live && state?.canPick && owner && !owner.archived && owner.kind !== 'room' && (
          <Icon
            label="요소 선택"
            aria-pressed={picking}
            onClick={() => {
              pick(!picking)
              setReference(undefined)
              pendingPick.current = undefined
            }}
          >
            <MousePointer2 />
          </Icon>
        )}
        <Icon label="웹 페이지에서 찾기" disabled={!live} onClick={() => find(!finding)}>
          <Search />
        </Icon>
      </form>
      {finding && (
        <form
          className="panel-find"
          onSubmit={(e) => {
            e.preventDefault()
            lookup()
          }}
        >
          <input ref={field} readOnly={!live} maxLength={180} autoFocus aria-label="웹 페이지 검색어" />
          <button type="button" disabled={!live} onClick={() => lookup(true)}>
            이전
          </button>
          <button disabled={!live}>다음</button>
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
      {(picking || reference !== undefined) && live && state?.canPick && (
        <div className="panel-find orbit-enter">
          {picking ? (
            <span>참조할 요소를 선택하세요.</span>
          ) : !reference ? (
            <span>이 요소는 참조할 수 없습니다.</span>
          ) : (
            <>
              <code className="truncate" title={reference}>
                {reference}
              </code>
              <button
                type="button"
                onClick={() => {
                  window.dispatchEvent(
                    new CustomEvent('orbit-terminal-text', {
                      detail: { id: thread, selected: reference, source: 'browser' },
                    }),
                  )
                  setReference(undefined)
                  go('thread', thread)
                }}
              >
                대화에 추가
              </button>
            </>
          )}
          <Icon
            label="닫기"
            onClick={() => {
              pick(false)
              setReference(undefined)
            }}
          >
            <X />
          </Icon>
        </div>
      )}
      <div className="screen">
        {!live && (
          <BrowserProgress
            key={'progress-' + attempt}
            message={error || '브라우저 여는 중'}
            pending={retrying}
            frozen={!!state}
            retry={() => retry(attempt + 1)}
          />
        )}
        <img
          alt=""
          draggable={false}
          ref={image}
          style={picking ? { cursor: 'crosshair' } : undefined}
          onClick={(e) => {
            if (!live) return
            if (picking) {
              pick(false)
              if (!state?.canPick) return
              const request = crypto.randomUUID()
              pendingPick.current = request
              send({ action: 'pick', request, ...point(e) })
              return
            }
            input.current?.focus({ preventScroll: true })
            send({ action: 'click', ...point(e) })
          }}
          onWheel={(e) => {
            send({ action: 'wheel', ...point(e), dx: e.deltaX, dy: e.deltaY })
          }}
        />
        {state?.tabs[state.current]?.url === 'about:blank' && (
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
                readOnly={!live}
                name="query"
                aria-label="새 탭 검색"
                autoComplete="off"
                placeholder={placeholder}
              />
              <button disabled={!live} type="submit" className="icon" aria-label="이동">
                <ArrowRight />
              </button>
            </label>
            <small>다른 대화와 로그인 정보를 공유하지 않습니다.</small>
          </form>
        )}
        <textarea
          aria-label="브라우저 키보드"
          readOnly={!live}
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
      {live && state.info && (
        <div className="error" role="status">
          {state.info}
        </div>
      )}
    </section>
  )
}
