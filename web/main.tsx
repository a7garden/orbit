import { openAs, configure, useDevice, currentDevice, matches, binding, keyLabel } from './preferences.ts'
import { Notifications } from './notifications.tsx'
import { createRoot } from 'react-dom/client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronRight, Layers3, Search, X } from 'lucide-react'
import type { Command, View } from '../shared/model.ts'
import { Body, labels } from './screens.tsx'
import { navigation } from './navigation.tsx'
import { Context, ErrorNote, Icon, useOrbit, type Page, type Sheet } from './ui.tsx'
import { UpdateNotice } from './update.tsx'
import { ProjectWorkspace, WorkspaceProvider } from './workspace.tsx'
import { Workbench, WindowTabs } from './workbench.tsx'
import { Forms } from './forms.tsx'
import { Setup } from './setup.tsx'
import { mac, preference } from './device.tsx'
import './style.css'
import './setup.css'
import './bench.css'
import './orbit.css'
import './rooms.css'
import './rail.css'
import './preferences.css'
import { RailLists } from './rail.tsx'

function route() {
  const [p, key, focus] = location.hash.slice(1).split('/')
  try {
    if (Object.hasOwn(labels, p))
      return {
        page: p as Page,
        current: key ? decodeURIComponent(key) : undefined,
        focus: p === 'thread' && /^[a-f0-9-]{36}$/.test(focus) ? focus : undefined,
      }
  } catch {
    /* malformed location: fall back to the inbox */
  }
  return { page: 'inbox' as Page, current: undefined, focus: undefined }
}

function Sidebar({
  open,
  toggle,
  connected,
  focus,
}: {
  open: boolean
  toggle: () => void
  connected: boolean
  focus: number
}) {
  const { state, edit, go, page } = useOrbit()
  const device = useDevice()
  function activityBar(position: 'top' | 'bottom') {
    return navigation()
      .filter((a) => a.activity === position && !device.hidden['nav:' + a.id])
      .map(({ id, label, icon: Symbol, badge }) => {
        const notice = badge?.(state)
        return (
          <Icon key={id} label={label} aria-current={page === id ? 'page' : undefined} onClick={() => go(id)}>
            <Symbol />
            {notice && <span className="activity-dot" aria-label={notice} />}
          </Icon>
        )
      })
  }
  const windows =
    state.mode === 'pi'
      ? state.quota?.windows.filter((w) => w.resetAt > Date.now()).sort((a, b) => a.minutes - b.minutes)
      : undefined
  const modeDot = !connected
    ? 'offline'
    : state.mode === 'offline'
      ? 'offline'
      : state.mode === 'preview'
        ? 'preview'
        : 'live'
  return (
    <aside className="navigation" aria-label="작업 공간">
      <nav className="activity-rail" aria-label="도구 모음">
        <Icon label="작업 공간 사이드바" aria-expanded={open} onClick={toggle}>
          <Layers3 />
        </Icon>
        {activityBar('top')}
        <div className="rail-spacer" />
        {activityBar('bottom')}
      </nav>
      <div className="brand">
        <img src="/axis.svg" alt="" />
        orbit
        <Icon label="메뉴 닫기" className="icon mobile-only" onClick={toggle}>
          <X />
        </Icon>
      </div>
      <div className="workspace-rail">
        <button
          className="plain rail-search"
          type="button"
          aria-label={'빠른 이동 (' + keyLabel(binding('switch')) + ')'}
          onClick={() => edit({ kind: 'switch' })}
        >
          <Search />
          검색<kbd>{keyLabel(binding('switch'))}</kbd>
        </button>
        <RailLists focus={focus} />
        <div className="base">
          {device.quotaMode !== 'hidden' && !!windows?.length && (
            <button
              className="quota-brief plain"
              onClick={() => go('settings', 'agent')}
              title="ChatGPT 계정 한도"
            >
              <span>{device.quotaMode === 'left' ? '남은 한도' : '사용한 한도'}</span>
              {windows.map((w, i) => (
                <b key={i}>
                  {w.minutes % 1440 === 0
                    ? w.minutes / 1440 + '일'
                    : w.minutes % 60 === 0
                      ? w.minutes / 60 + '시간'
                      : w.minutes + '분'}{' '}
                  {Number((device.quotaMode === 'used' ? w.used : 100 - w.used).toFixed(1))}%
                </b>
              ))}
            </button>
          )}
          <button className="mode plain" onClick={() => go('settings', 'access')} title="Mac 연결과 권한">
            <span className={'status-dot ' + modeDot} aria-hidden />
            <span className="truncate">
              {!connected
                ? '재연결 중'
                : state.mode === 'preview'
                  ? '미리보기'
                  : state.mode === 'pi'
                    ? '로컬 Pi'
                    : '관리 전용'}
            </span>
            <ChevronRight />
          </button>
        </div>
      </div>
    </aside>
  )
}

function App() {
  const [state, setState] = useState<View>()
  const device = useDevice()
  const [{ page, current, focus }, navigate] = useState(route)
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [busy, setBusy] = useState(false)
  const [controls, setControls] = useState<HTMLDivElement | null>(null)
  const sending = useRef(false)
  const [error, warn] = useState('')
  const [connected, connect] = useState(true)
  const [compact, setCompact] = useState(matchMedia('(max-width: 760px)').matches)
  const [open, toggle] = useState(!compact || location.hash === '#threads')
  const [threadFocus, focusThreads] = useState(location.hash === '#threads' ? 1 : 0)
  useEffect(() => {
    if (compact && !open) focusThreads(0)
  }, [compact, open])
  function showThreads() {
    setSheet(null)
    toggle(true)
    focusThreads((n) => n + 1)
  }
  const sequence = useRef(0)
  const limit = useRef(100)
  const refresh = useCallback(async () => {
    const latest = ++sequence.current
    try {
      const { page, current, focus } = route()
      const query = new URLSearchParams({ limit: String(limit.current) })
      if (page === 'thread' && current) query.set('thread', current)
      if (focus) query.set('focus', focus)
      const response = await fetch('/api/state?' + query, { headers: { 'X-Orbit-Client': '1' } })
      if (!response.ok) throw Error()
      const data: View = await response.json()
      const main = data.threads.find((t) => t.main)
      if (sequence.current === latest) {
        if (
          !location.hash &&
          !data.policy?.onboarded &&
          data.mode !== 'preview' &&
          !!main &&
          data.threads.length === 1 &&
          !data.runs.length &&
          !data.automations.length &&
          !data.projects.length &&
          !data.groups.length &&
          !data.packs.length &&
          !data.global
        ) {
          history.replaceState(null, '', '#setup')
          navigate(route())
        } else if (!location.hash && main && data.mode !== 'preview') {
          const resume =
            currentDevice().restore &&
            data.threads.find((t) => !t.archived && t.id === preference('recentThread'))
          history.replaceState(null, '', '#thread/' + (resume || main).id)
          navigate(route())
        }
        setState(data)
        connect(true)
      }
    } catch {
      if (sequence.current === latest) connect(false)
    }
  }, [])
  useEffect(() => {
    void refresh()
    const warning = (e: Event) => warn((e as CustomEvent<string>).detail)
    window.addEventListener('orbit-warning', warning)
    const events = new EventSource('/api/events' + (mac ? '?app=mac' : ''))
    events.onmessage = () => void refresh()
    events.onerror = () => connect(false)
    const resize = (e: MediaQueryListEvent) => {
      setCompact(e.matches)
      toggle(!e.matches)
    }
    const mq = matchMedia('(max-width: 760px)')
    mq.addEventListener('change', resize)
    const changed = () => {
      limit.current = 100
      navigate(route())
      warn('')
      setSheet(null)
      if (location.hash === '#threads') showThreads()
      else if (mq.matches) toggle(false)
      void refresh()
    }
    window.addEventListener('hashchange', changed)
    return () => {
      window.removeEventListener('orbit-warning', warning)
      events.close()
      mq.removeEventListener('change', resize)
      window.removeEventListener('hashchange', changed)
    }
  }, [refresh])
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (route().page === 'setup') return
      if (!sheet && matches(e, 'sidebar')) {
        e.preventDefault()
        toggle((v) => !v)
        return
      }
      if (
        !sheet &&
        !e.defaultPrevented &&
        !e.isComposing &&
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        ['=', '+', '-', '0'].includes(e.key) &&
        !(e.target instanceof Element && e.target.closest('.xterm,[data-record-key],.browser-panel'))
      ) {
        e.preventDefault()
        const zoom = e.key === '0' ? 1 : currentDevice().zoom + (e.key === '-' ? -0.05 : 0.05)
        configure({ zoom: Math.max(0.8, Math.min(1.3, Math.round(zoom * 100) / 100)) })
        return
      }
      if (!sheet && (matches(e, 'find') || matches(e, 'search'))) {
        e.preventDefault()
        if (matches(e, 'find') && page === 'settings') {
          window.dispatchEvent(new Event('orbit-search-settings'))
          return
        }
        edit({ kind: 'search', thread: matches(e, 'find') && page === 'thread' ? current : undefined })
        return
      }
      if (!sheet && matches(e, 'dashboard')) {
        e.preventDefault()
        location.hash = 'settings/execution'
        return
      }
      const newTerminal = matches(e, 'newTerminal')
      if (!sheet && (matches(e, 'session') || newTerminal)) {
        e.preventDefault()
        edit({
          kind: 'session',
          surface: newTerminal ? 'terminal' : undefined,
          project:
            page === 'project'
              ? current
              : page === 'page'
                ? state?.pages?.find((p) => p.id === current)?.project
                : page === 'thread'
                  ? (state?.threads.find((t) => t.id === current)?.project ?? undefined)
                  : undefined,
        })
        return
      }
      if (matches(e, 'settings') && !sheet) {
        e.preventDefault()
        location.hash = 'settings'
        return
      }
      if (e.key === 'Escape' && compact && !sheet) toggle(false)
      if (matches(e, 'switch') && !sheet) {
        e.preventDefault()
        if (compact) toggle(false)
        setSheet({ kind: 'switch' })
      }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [compact, sheet, page, current, state?.threads, state?.projects, state?.pages, state?.policy])
  useEffect(() => {
    if (current && page === 'thread' && state?.threads.some((t) => t.id === current && !t.archived))
      preference('recentThread', current)
  }, [current, page, state?.threads])
  useEffect(() => {
    const root = document.documentElement
    root.style.zoom = String(device.zoom)
    root.dataset.uiFont = device.uiFont
    root.dataset.orbitFont = device.font
    for (const [k, v] of Object.entries({
      size: device.size + 'px',
      code: device.codeSize + 'px',
      leading: String(device.leading),
      width: device.width + 'px',
    }))
      root.style.setProperty('--chat-' + k, v)
    root.classList.toggle('less-motion', device.reduce)
    root.classList.toggle('dense', device.dense)
    root.classList.toggle('high-contrast', device.contrast)
  }, [device])
  const protect = !!(
    device.confirmClose &&
    page === 'thread' &&
    state?.runs.some((r) => r.thread === current && ['queued', 'starting', 'running'].includes(r.phase))
  )
  useEffect(() => {
    if (mac) {
      void mac.postMessage({ confirmClose: protect }).catch(() => {})
      return
    }
    if (!protect) return
    const before = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', before)
    return () => window.removeEventListener('beforeunload', before)
  }, [protect])
  function edit(s: Sheet | null) {
    warn('')
    if (s?.kind === 'session' && s.project && !s.configure) {
      const project = s.project
      const surface =
        s.surface ??
        state?.projects.find((p) => p.id === project)?.policy?.surface ??
        state?.policy?.surface ??
        'chat'
      const from = location.hash
      setSheet(null)
      void execute({ type: 'project.session', project }).then((id) => {
        if (!id || location.hash !== from) return
        openAs(id, surface)
        go('thread', id)
      })
    } else setSheet(s)
    if (compact) toggle(false)
  }
  function go(page: Page, id?: string) {
    edit(null)
    const next = page + (id ? '/' + encodeURIComponent(id) : '')
    if (route().page === 'setup') location.replace('#' + next)
    else location.hash = next
  }
  function focusSurface(target: 'project' | 'page' | 'thread' | 'inbox', id?: string) {
    // Focusing a neighboring surface is not a navigation: do not dismiss its just-opened sheet.
    history.replaceState(null, '', '#' + target + (id ? '/' + encodeURIComponent(id) : ''))
    limit.current = 100
    navigate({ page: target, current: id, focus: undefined })
    warn('')
    void refresh()
  }
  async function execute(command: Command) {
    if (sending.current) return ''
    sending.current = true
    setBusy(true)
    warn('')
    try {
      const response = await fetch('/api/commands', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Orbit-Client': '1' },
        body: JSON.stringify(command),
      })
      const result = await response.json()
      if (!response.ok) {
        warn(result.error)
        return ''
      }
      await refresh()
      return result.id as string
    } catch {
      warn('결과를 확인하지 못했습니다. 다시 보내기 전에 작업 기록을 확인하세요.')
      return ''
    } finally {
      sending.current = false
      setBusy(false)
    }
  }
  if (!state)
    return (
      <div className="empty">
        <img width={46} src="/axis.svg" alt="orbit" />
        {!connected && <button onClick={refresh}>다시 연결</button>}
      </div>
    )
  const workPage = page === 'page' ? state.pages?.find((p) => p.id === current) : undefined
  const thread = page === 'thread' ? state.threads.find((t) => t.id === current) : undefined
  const project = state.projects.find(
    (p) => p.id === (page === 'project' ? current : (workPage?.project ?? thread?.project)),
  )
  return (
    <Context.Provider
      value={{
        state,
        page,
        sheet,
        current,
        focus,
        showThreads,
        go,
        edit,
        execute,
        busy,
        error,
        clear: () => warn(''),
        earlier: () => {
          limit.current += 100
          void refresh()
        },
      }}
    >
      <Notifications connected={connected} />
      {page === 'setup' ? (
        <Setup connected={connected} />
      ) : (
        <div className={'app' + (open ? ' open' : '')}>
          {(!compact || open) && (
            <Sidebar open={open} toggle={() => toggle(!open)} focus={threadFocus} connected={connected} />
          )}
          {open && compact && (
            <button aria-label="사이드바 닫기" className="veil" onClick={() => toggle(false)} />
          )}
          <main inert={open && compact}>
            <WorkspaceProvider key={state.mode} focusSurface={focusSurface}>
              <WindowTabs
                controls={setControls}
                label={
                  page === 'settings' || page === 'history'
                    ? labels[page]
                    : workPage?.name || current || labels[page]
                }
                toggle={() => toggle(!open)}
              />
              {!connected && (
                <div className="error" role="status">
                  서버에 다시 연결하는 중입니다.<button onClick={refresh}>새로고침</button>
                </div>
              )}
              <UpdateNotice />
              {!sheet && <ErrorNote />}
              <Workbench
                controls={controls}
                key={project ? 'workspace:' + project.id : page === 'settings' ? page : page + '-' + current}
                thread={thread}
                project={project}
              >
                {project ? <ProjectWorkspace /> : <Body />}
              </Workbench>
            </WorkspaceProvider>
          </main>
          {sheet && <Forms sheet={sheet} key={sheet.kind} />}
        </div>
      )}
    </Context.Provider>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
