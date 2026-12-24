import { openAs, configure, useDevice, currentDevice, matches, binding, keyLabel } from './preferences.ts'
import { Notifications } from './notifications.tsx'
import { createRoot } from 'react-dom/client'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronRight, Plus, Search, X } from 'lucide-react'
import type { Command, View } from '../shared/model.ts'
import { Body, labels } from './screens.tsx'
import { navigation } from './navigation.tsx'
import { Context, Icon, useOrbit, type Page, type Sheet } from './ui.tsx'
import { SidebarUpdatePill, UpdateManager } from './update.tsx'
import { ProjectWorkspace, WorkspaceProvider } from './workspace.tsx'
import { Workbench } from './workbench.tsx'
import { Forms } from './forms.tsx'
import { Setup } from './setup.tsx'
import { mac, preference } from './device.tsx'
import { SidebarToggleIcon } from './chrome.tsx'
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

const MIN_SIDEBAR_WIDTH = 228
const MAX_SIDEBAR_WIDTH = 420
const DEFAULT_SIDEBAR_WIDTH = 272

function Sidebar({
  open,
  compact,
  width,
  resizing,
  onResize,
  onResizeState,
  toggle,
  connected,
  focus,
}: {
  open: boolean
  compact: boolean
  width: number
  resizing: boolean
  onResize: (next: number) => void
  onResizeState: (active: boolean) => void
  toggle: () => void
  connected: boolean
  focus: number
}) {
  const { state, edit, go, page } = useOrbit()
  const device = useDevice()
  const [scrolled, setScrolled] = useState(false)
  const navItems = navigation()
  const topNav = navItems.filter((a) => a.activity === 'top' && !device.hidden['nav:' + a.id])
  const bottomNav = navItems.filter(
    (a) => a.activity === 'bottom' && (a.id === 'settings' || !device.hidden['nav:' + a.id]),
  )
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
    <aside
      className={
        'navigation-shell' + (open ? ' is-open' : ' is-collapsed') + (resizing ? ' is-resizing' : '')
      }
      style={!compact ? ({ '--sidebar-width': width + 'px' } as React.CSSProperties) : undefined}
      inert={!open || undefined}
      aria-hidden={!open || undefined}
      aria-label="작업 공간"
    >
      <div className="navigation-inner">
        <div className="sidebar-header-row">
          {compact && (
            <button type="button" className="plain brand-pill" onClick={() => go('inbox')}>
              <img src="/axis.svg" alt="" />
              <span>orbit</span>
            </button>
          )}
          <div className="sidebar-header-actions">
            <Icon
              label={'새 세션 (' + keyLabel(binding('session')) + ')'}
              onClick={() => edit({ kind: 'session' })}
            >
              <Plus />
            </Icon>
            {compact && (
              <Icon label="메뉴 닫기" className="icon mobile-only" onClick={toggle}>
                <X />
              </Icon>
            )}
          </div>
        </div>
        <div className="sidebar-scroll-line" data-scrolled={scrolled} aria-hidden />
        <div
          className="sidebar-viewport"
          onScroll={(e) => {
            const next = e.currentTarget.scrollTop > 2
            if (next !== scrolled) setScrolled(next)
          }}
        >
          <nav className="sidebar-nav" aria-label="주요 메뉴">
            <button
              className="plain rail-search"
              type="button"
              aria-label={'빠른 이동 (' + keyLabel(binding('switch')) + ')'}
              onClick={() => edit({ kind: 'switch' })}
            >
              <Search />
              <span>검색</span>
              <kbd>{keyLabel(binding('switch'))}</kbd>
            </button>
            {topNav.map(({ id, title, label, icon: Symbol, badge }) => {
              const notice = badge?.(state)
              const count = notice ? /\d+/.exec(notice)?.[0] : undefined
              const urgent = notice?.includes('확인 필요')
              return (
                <button
                  key={id}
                  type="button"
                  className="nav sidebar-nav-item"
                  title={notice ? `${label} · ${notice}` : label}
                  aria-current={page === id ? 'page' : undefined}
                  onClick={() => go(id)}
                >
                  <Symbol />
                  <span className="truncate">{title}</span>
                  {notice && (
                    <span className={'nav-pill' + (urgent ? ' urgent' : '')} aria-label={notice}>
                      {count ?? ''}
                    </span>
                  )}
                </button>
              )
            })}
          </nav>
          <RailLists focus={focus} />
        </div>
        <footer className="sidebar-footer">
          <SidebarUpdatePill />
          {device.quotaMode !== 'hidden' && !!windows?.length && (
            <button
              type="button"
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
          <div className="sidebar-toolbar" role="toolbar" aria-label="하단 도구">
            <div className="sidebar-toolbar-left">
              {bottomNav.map((item) => {
                const { id, label, icon: Symbol } = item
                const shortcut = 'shortcut' in item ? item.shortcut : undefined
                return (
                  <Icon
                    key={id}
                    label={shortcut ? `${label} (${shortcut})` : label}
                    aria-current={page === id ? 'page' : undefined}
                    onClick={() => go(id)}
                  >
                    <Symbol />
                  </Icon>
                )
              })}
            </div>
            <button
              type="button"
              className="mode plain"
              onClick={() => go('settings', 'connection')}
              title="호스트 연결 및 실행 환경"
            >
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
        </footer>
      </div>
      {!compact && open && (
        <div
          className="sidebar-resize-seam"
          role="separator"
          tabIndex={0}
          aria-label="좌측 사이드바 너비"
          aria-orientation="vertical"
          aria-valuemin={MIN_SIDEBAR_WIDTH}
          aria-valuemax={MAX_SIDEBAR_WIDTH}
          aria-valuenow={width}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            onResizeState(true)
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) onResize(e.clientX)
          }}
          onPointerUp={() => onResizeState(false)}
          onPointerCancel={() => onResizeState(false)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
              e.preventDefault()
              onResize(width + (e.key === 'ArrowRight' ? 16 : -16))
            }
          }}
          onDoubleClick={() => onResize(DEFAULT_SIDEBAR_WIDTH)}
        />
      )}
    </aside>
  )
}

function App() {
  const [state, setState] = useState<View>()
  const device = useDevice()
  const [{ page, current, focus }, navigate] = useState(route)
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [busy, setBusy] = useState(false)
  const sending = useRef(false)
  const [error, warn] = useState('')
  const [connected, connect] = useState(true)
  const [compact, setCompact] = useState(matchMedia('(max-width: 760px)').matches)
  const [open, setOpen] = useState(() =>
    matchMedia('(max-width: 760px)').matches
      ? location.hash === '#threads'
      : preference('sidebar') !== 'closed' || location.hash === '#threads',
  )
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const saved = Number(preference('sidebarWidth'))
    return saved >= MIN_SIDEBAR_WIDTH && saved <= MAX_SIDEBAR_WIDTH ? saved : DEFAULT_SIDEBAR_WIDTH
  })
  const [resizingSidebar, setResizingSidebar] = useState(false)
  const leftClusterRef = useRef<HTMLDivElement>(null)
  const [collapsedLeftWidth, setCollapsedLeftWidth] = useState(mac ? 158 : 104)
  const [threadFocus, focusThreads] = useState(location.hash === '#threads' ? 1 : 0)
  const lastWorkspace = useRef<{ page: Page; current?: string }>({ page: 'inbox' })

  if (page !== 'settings' && page !== 'setup') {
    lastWorkspace.current = { page, current }
  }

  function toggleSidebar(next?: boolean) {
    setOpen((prev) => {
      const value = typeof next === 'boolean' ? next : !prev
      if (!compact) preference('sidebar', value ? 'open' : 'closed')
      return value
    })
  }

  function resizeSidebar(next: number) {
    const clamped = Math.round(Math.max(MIN_SIDEBAR_WIDTH, Math.min(MAX_SIDEBAR_WIDTH, next)))
    setSidebarWidth(clamped)
    preference('sidebarWidth', String(clamped))
  }

  useLayoutEffect(() => {
    const el = leftClusterRef.current
    if (!el || compact) return
    const measure = () => {
      const w = Math.ceil(el.getBoundingClientRect().width)
      if (w > 0) setCollapsedLeftWidth(w)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    measure()
    return () => observer.disconnect()
  }, [compact, page, !!state])

  useEffect(() => {
    if (compact && !open) focusThreads(0)
  }, [compact, open])

  function showThreads() {
    setSheet(null)
    if (page === 'settings') {
      const prev = lastWorkspace.current
      location.hash = prev.page + (prev.current ? '/' + encodeURIComponent(prev.current) : '')
    }
    toggleSidebar(true)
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
      setOpen(e.matches ? false : preference('sidebar') !== 'closed')
    }
    const mq = matchMedia('(max-width: 760px)')
    mq.addEventListener('change', resize)
    const changed = () => {
      limit.current = 100
      navigate(route())
      warn('')
      setSheet(null)
      if (location.hash === '#threads') showThreads()
      else if (mq.matches) setOpen(false)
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
      // The surface prompt is a modal window but not a sheet, so ask the document as well.
      if (document.querySelector('dialog[open]') && sheet?.kind !== 'switch') return
      if (!sheet && matches(e, 'sidebar') && page !== 'settings') {
        e.preventDefault()
        toggleSidebar()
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
      // matches() rejects an event that is already handled: read the chord before preventDefault().
      const find = matches(e, 'find')
      if (!sheet && (find || matches(e, 'search'))) {
        e.preventDefault()
        if (find && page === 'settings') {
          window.dispatchEvent(new Event('orbit-search-settings'))
          return
        }
        edit({ kind: 'search', thread: find && page === 'thread' ? current : undefined })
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
        if (page === 'settings') closeSettings()
        else location.hash = 'settings'
        return
      }
      if (e.key === 'Escape' && !sheet) {
        if (
          page === 'settings' &&
          !(e.target instanceof Element && e.target.closest('input,textarea,select,[data-record-key]'))
        ) {
          e.preventDefault()
          closeSettings()
          return
        }
        if (compact && open) toggleSidebar(false)
      }
      if (matches(e, 'switch')) {
        e.preventDefault()
        // Like ⌘⇧P for the command menu, the shortcut that opened the palette closes it.
        if (sheet?.kind === 'switch') edit(null)
        else if (!sheet) {
          if (compact) setOpen(false)
          setSheet({ kind: 'switch' })
        }
      }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [compact, open, sheet, page, current, state?.threads, state?.projects, state?.pages, state?.policy])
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

  useEffect(() => {
    if (!resizingSidebar) return
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    return () => {
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }
  }, [resizingSidebar])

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
    if (compact) setOpen(false)
  }
  function go(target: Page, id?: string) {
    edit(null)
    const next = target + (id ? '/' + encodeURIComponent(id) : '')
    if (route().page === 'setup') location.replace('#' + next)
    else location.hash = next
  }
  function closeSettings() {
    const prev = lastWorkspace.current
    go(prev.page, prev.current)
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
  const inboxNotice = navigation()
    .find((n) => n.id === 'inbox')
    ?.badge?.(state)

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
        closeSettings,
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
      <UpdateManager>
        <Notifications connected={connected} />
        {page === 'setup' ? (
          <Setup connected={connected} />
        ) : page === 'settings' ? (
          <div className="app settings-shell" data-shell-card="">
            <Body />
            {sheet && <Forms sheet={sheet} key={sheet.kind} />}
          </div>
        ) : (
          <div
            className={'app' + (open ? ' open' : ' collapsed') + (compact ? ' is-compact' : '')}
            data-shell-card=""
          >
            {!compact && (
              <div ref={leftClusterRef} className={'titlebar-left' + (open ? '' : ' is-floating')}>
                <span className="traffic-light-pad" aria-hidden />
                <button
                  type="button"
                  className="plain brand-pill"
                  onClick={() => go('inbox')}
                  title="받은함으로 이동"
                >
                  <img src="/axis.svg" alt="" />
                  <span>orbit</span>
                </button>
                <button
                  type="button"
                  className="sidebar-toggle"
                  aria-label="사이드바 전환"
                  aria-expanded={open}
                  title={'사이드바 전환 (' + keyLabel(binding('sidebar')) + ')'}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => toggleSidebar()}
                >
                  <SidebarToggleIcon side="left" />
                  {!open && inboxNotice && (
                    <span
                      className={'toggle-dot' + (inboxNotice.includes('확인 필요') ? ' urgent' : '')}
                      aria-label={inboxNotice}
                    />
                  )}
                </button>
              </div>
            )}
            <Sidebar
              open={open}
              compact={compact}
              width={sidebarWidth}
              resizing={resizingSidebar}
              onResize={resizeSidebar}
              onResizeState={setResizingSidebar}
              toggle={() => toggleSidebar()}
              focus={threadFocus}
              connected={connected}
            />
            {open && compact && (
              <button
                type="button"
                aria-label="사이드바 닫기"
                className="veil"
                onClick={() => toggleSidebar(false)}
              />
            )}
            <WorkspaceProvider key={state.mode} focusSurface={focusSurface}>
              <Workbench
                key={project ? 'workspace:' + project.id : page + '-' + current}
                thread={thread}
                project={project}
                sidebarOpen={open}
                compact={compact}
                collapsedLeftWidth={collapsedLeftWidth}
                toggleSidebar={() => toggleSidebar()}
                connected={connected}
                onRefresh={refresh}
                windowLabel={page === 'history' ? labels[page] : workPage?.name || current || labels[page]}
              >
                {project ? <ProjectWorkspace /> : <Body />}
              </Workbench>
            </WorkspaceProvider>
            {sheet && <Forms sheet={sheet} key={sheet.kind} />}
          </div>
        )}
      </UpdateManager>
    </Context.Provider>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
