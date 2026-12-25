import { openAs, configure, useDevice, currentDevice, matches, binding, keyLabel } from './preferences.ts'
import { Notifications } from './notifications.tsx'
import { confirmDelivery } from './delivery.ts'

import { createRoot } from 'react-dom/client'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Plus, Search, X } from 'lucide-react'
import { windowThreads } from '../shared/session-tabs.ts'
import type { Command, View } from '../shared/model.ts'
import { Body, labels } from './screens.tsx'
import { ACTIVITY_WIDTH, ActivityBar, ActivityList, railPage, type ListMode } from './activity-bar.tsx'
import { Context, ErrorNote, outside, Icon, useOrbit, type Page, type Sheet } from './ui.tsx'
import { SidebarUpdatePill, UpdateManager } from './update.tsx'
import { ProjectWorkspace, WorkspaceProvider } from './workspace.tsx'
import { Workbench } from './workbench.tsx'
import { Forms } from './forms.tsx'
import { Setup } from './setup.tsx'
import { mac, preference } from './device.tsx'
import { OrbitBrand } from './orbit-brand.tsx'
import { SidebarToggleIcon } from './chrome.tsx'
import { Hints } from './hints.tsx'
import { ContextMenus } from './context-menu.tsx'
import './style.css'
import './setup.css'
import './bench.css'
import './orbit.css'
import './rooms.css'
import './rail.css'
import './preferences.css'
import './controls.css'
import '../shared/orbit-ui.css'
import { watchEdges } from './scrollbars.ts'
import { ProviderUsage } from './provider-usage.tsx'
import { RailLists } from './rail.tsx'

import { newAgentSurface } from '../shared/preferences.ts'
import type { ToolTab } from '../shared/layout.ts'
function route(hash: string = location.hash) {
  const [p, key, focus] = hash.slice(1).split('/')
  try {
    if (Object.hasOwn(labels, p))
      return {
        page: p as Page,
        tool:
          p === 'thread' && (focus === 'terminal' || focus === 'browser' || focus === 'shell')
            ? (focus as ToolTab)
            : undefined,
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
  mode,
  selectList,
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
  mode: ListMode
  selectList: (mode: ListMode) => void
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
  const { state, edit, go } = useOrbit()
  const device = useDevice()
  const [scrolled, setScrolled] = useState(false)
  return (
    <aside
      className={
        'navigation-shell' + (open ? ' is-open' : ' is-collapsed') + (resizing ? ' is-resizing' : '')
      }
      style={
        { '--activity-width': ACTIVITY_WIDTH + 'px', '--sidebar-width': width + 'px' } as React.CSSProperties
      }
      inert={(compact && !open) || undefined}
      aria-hidden={(compact && !open) || undefined}
      aria-label="작업 공간"
    >
      <ActivityBar mode={mode} open={open} select={selectList} />
      <div
        className="navigation-inner"
        id="workspace-list-region"
        inert={!open || undefined}
        aria-hidden={!open || undefined}
      >
        <div className="sidebar-header-row">
          {compact && (
            <button
              type="button"
              className="plain brand-pill"
              onClick={() => go('inbox')}
              aria-label="orbit 받은함으로 이동"
            >
              <OrbitBrand />
            </button>
          )}
          <div className="sidebar-header-actions">
            <Icon
              label={'새 대화 (' + keyLabel(binding('session')) + ')'}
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
        <div className="sidebar-scroll-line" data-scrolled={mode === 'workspaces' && scrolled} aria-hidden />
        <div
          ref={watchEdges}
          className="sidebar-viewport"
          hidden={mode !== 'workspaces'}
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
          </nav>
          <RailLists focus={focus} />
        </div>
        <div ref={watchEdges} className="sidebar-viewport activity-list" hidden={mode !== 'activity'}>
          <ActivityList />
        </div>
        <footer className="sidebar-footer">
          <SidebarUpdatePill />
          {device.quotaMode !== 'hidden' && state.mode !== 'offline' && (
            <ProviderUsage used={device.quotaMode === 'used'} />
          )}
          {!connected && (
            <span role="status" className="sidebar-reconnecting">
              재연결 중…
            </span>
          )}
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
            if (e.currentTarget.hasPointerCapture(e.pointerId))
              onResize(
                e.clientX / (Number(getComputedStyle(document.documentElement).zoom) || 1) - ACTIVITY_WIDTH,
              )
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

function isUtility(page: Page) {
  return page === 'settings' || railPage(page)
}

function UtilityLayer({ active }: { active: ReturnType<typeof route> }) {
  const orbit = useOrbit()
  const ref = useRef<HTMLDialogElement>(null)
  const pressed = useRef(false)
  const settings = active.page === 'settings'
  const globalFeed = !!orbit.historyThread && (active.page === 'history' || active.page === 'automation')
  const [feed, setFeed] = useState<View>()
  const [failed, fail] = useState(false)
  const [count, more] = useState(100)
  const [attempt, retry] = useState(0)

  // Keep the workspace's paginated transcript mounted. Only activity views
  // launched above a thread need a separate, unfiltered run window.
  useEffect(() => {
    if (!globalFeed) return
    const controller = new AbortController()
    const signal = controller.signal
    void fetch('/api/state?limit=' + count, { signal, headers: { 'X-Orbit-Client': '1' } })
      .then(async (response) => {
        if (!response.ok) throw Error()
        const data: View = await response.json()
        if (!signal.aborted) {
          setFeed(data)
          fail(false)
        }
      })
      .catch(() => {
        if (!signal.aborted) fail(true)
      })
    return () => controller.abort()
  }, [globalFeed, orbit.state, count, attempt])

  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  const close = () => {
    if (!orbit.busy && !orbit.sheet) orbit.closeSettings?.()
  }
  return (
    <Context.Provider
      value={{
        ...orbit,
        ...active,
        ...(globalFeed && feed
          ? {
              state: { ...orbit.state, runs: feed.runs, earlier: feed.earlier },
              historyThread: undefined,
              earlier: () => more((n) => n + 100),
            }
          : {}),
      }}
    >
      <dialog
        ref={ref}
        className={'utility-layer ' + (settings ? 'settings-shell' : 'activity-shell')}
        aria-label={labels[active.page]}
        onCancel={(e) => {
          e.preventDefault()
          close()
        }}
        onPointerDown={(e) => {
          pressed.current = outside(e)
        }}
        onClick={(e) => {
          const backdrop = pressed.current
          pressed.current = false
          if (backdrop && outside(e)) close()
        }}
      >
        {!settings && (
          <Icon label={labels[active.page] + ' 닫기'} onClick={close}>
            <X />
          </Icon>
        )}
        {!orbit.sheet && <ErrorNote />}
        {globalFeed && failed && (
          <div role="alert" className="error">
            기록을 불러오지 못했습니다.
            <button
              onClick={() => {
                fail(false)
                retry((n) => n + 1)
              }}
            >
              다시 시도
            </button>
          </div>
        )}
        {globalFeed && !feed ? (
          !failed && (
            <div role="status" className="empty">
              기록을 불러오는 중…
            </div>
          )
        ) : (
          <Body />
        )}
      </dialog>
      {orbit.sheet && <Forms sheet={orbit.sheet} key={orbit.sheet.kind} />}
    </Context.Provider>
  )
}

function App() {
  const [state, setState] = useState<View & { historyThread?: string }>()
  const device = useDevice()
  const [active, navigate] = useState(route)
  const utility = isUtility(active.page)
  const workspace = useRef(route(history.state?.returnTo || '#inbox'))
  if (!utility) workspace.current = active
  const { page, current, focus, tool } = workspace.current
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [busy, setBusy] = useState(false)
  const sending = useRef(false)
  const drafts = useRef(recoveredThreads())
  function discardDrafts(ids: string[]) {
    const count = drafts.current.size
    for (const id of ids) drafts.current.delete(id)
    if (drafts.current.size === count) return
    const kept = new Set(drafts.current)
    setState((prev) => prev && { ...prev, threads: windowThreads(prev, kept) })
  }
  const [error, warn] = useState('')
  const [connected, connect] = useState(true)
  const [compact, setCompact] = useState(matchMedia('(max-width: 760px)').matches)
  const [mode, setMode] = useState<ListMode>('workspaces')
  const [listOpen, setOpen] = useState(() =>
    matchMedia('(max-width: 760px)').matches
      ? location.hash === '#threads'
      : preference('sidebar') !== 'closed' || location.hash === '#threads',
  )
  const open = listOpen
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const saved = Number(preference('sidebarWidth'))
    return saved >= MIN_SIDEBAR_WIDTH && saved <= MAX_SIDEBAR_WIDTH ? saved : DEFAULT_SIDEBAR_WIDTH
  })
  const [resizingSidebar, setResizingSidebar] = useState(false)
  const leftClusterRef = useRef<HTMLDivElement>(null)
  const [collapsedLeftWidth, setCollapsedLeftWidth] = useState(mac ? 158 : 104)
  const [threadFocus, focusThreads] = useState(location.hash === '#threads' ? 1 : 0)

  function selectList(next: ListMode) {
    if (next === mode) {
      toggleSidebar()
      return
    }
    setMode(next)
    toggleSidebar(true)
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
    setMode('workspaces')
    if (utility) closeSettings()
    toggleSidebar(true)
    focusThreads((n) => n + 1)
  }

  const sequence = useRef(0)
  const limit = useRef(100)
  const refresh = useCallback(async () => {
    const latest = ++sequence.current
    try {
      // A utility layer must not replace the active thread's history with the global feed.
      const target = route()
      const { page, current, focus } = isUtility(target.page) ? workspace.current : target
      const query = new URLSearchParams({ limit: String(limit.current) })
      if (page === 'thread' && current) query.set('thread', current)
      if (focus) query.set('focus', focus)
      const response = await fetch('/api/state?' + query, { headers: { 'X-Orbit-Client': '1' } })
      if (!response.ok) throw Error()
      const data: View = await response.json()
      if (sequence.current === latest) {
        for (const run of data.latest ?? data.runs) drafts.current.delete(run.thread)
        const all = data.threads
        data.threads = windowThreads(data, drafts.current)
        const main = data.threads.find((t) => t.main)
        if (
          page === 'thread' &&
          current &&
          !data.threads.some((t) => t.id === current) &&
          all.some((t) => t.id === current)
        ) {
          history.replaceState(null, '', '#inbox')
          navigate(route())
        }
        if (
          !location.hash &&
          !data.policy?.onboarded &&
          data.mode !== 'preview' &&
          !!main &&
          data.threads.length === 1 &&
          !data.runs.length &&
          !data.automations.length &&
          !data.projects.some((p) => p.id !== data.homeProject) &&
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
          const target =
            !resume && data.homeProject
              ? '#project/' + encodeURIComponent(data.homeProject)
              : '#thread/' + (resume || main).id
          history.replaceState(null, '', target)
          navigate(route())
        }
        setState({ ...data, historyThread: page === 'thread' ? current : undefined })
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
    events.addEventListener('browser-open', (event) => {
      const { page, current } = route()
      if (page === 'thread' && current === event.data)
        window.dispatchEvent(new CustomEvent('orbit-panel', { detail: 'browser' }))
    })
    events.onerror = () => connect(false)
    const resize = (e: MediaQueryListEvent) => {
      setCompact(e.matches)
      setOpen(e.matches ? false : preference('sidebar') !== 'closed')
    }
    const mq = matchMedia('(max-width: 760px)')
    mq.addEventListener('change', resize)
    const changed = (event: HashChangeEvent) => {
      const next = route()
      const previous = new URL(event.oldURL).hash
      const returning = isUtility(route(previous).page)
      if (isUtility(next.page) && !returning && !history.state?.returnTo) {
        history.replaceState({ returnTo: previous || '#inbox' }, '')
      }
      if (!returning && !isUtility(next.page)) limit.current = 100
      navigate(next)
      warn('')
      setSheet(null)
      if (location.hash === '#threads') showThreads()
      else if (mq.matches && !returning && !isUtility(next.page)) setOpen(false)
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
      if (route().page === 'setup' || document.querySelector('dialog.orbit-confirm[open]')) return
      // The surface prompt is a modal window but not a sheet, so ask the document as well.
      if (document.querySelector('dialog[open]:not(.utility-layer)') && sheet?.kind !== 'switch') return
      if (utility && !sheet) {
        if (active.page === 'settings' && (matches(e, 'find') || matches(e, 'search'))) {
          e.preventDefault()
          window.dispatchEvent(new Event('orbit-search-settings'))
        } else if (matches(e, 'settings')) {
          e.preventDefault()
          closeSettings()
        }
        return
      }
      if (!sheet && matches(e, 'sidebar')) {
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
        go('settings')
        return
      }
      if (e.key === 'Escape' && !sheet) {
        if (document.querySelector('.provider-panel:popover-open')) return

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
  }, [
    compact,
    open,
    sheet,
    utility,
    active.page,
    page,
    current,
    state?.threads,
    state?.projects,
    state?.pages,
    state?.policy,
  ])
  useEffect(() => {
    if (
      current &&
      page === 'thread' &&
      !drafts.current.has(current) &&
      state?.threads.some((t) => t.id === current && !t.archived)
    )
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
        s.surface ?? newAgentSurface(state?.policy, state?.projects.find((p) => p.id === project)?.policy)
      const from = location.hash
      setSheet(null)
      void execute({ type: 'project.session', project }).then((id) => {
        if (!id || location.hash !== from) return
        openAs(id, surface)
        go('thread', id)
      })
    } else setSheet(s)
    if (compact && !utility) setOpen(false)
  }
  function go(target: Page, id?: string, tool?: ToolTab) {
    const next = target + (id ? '/' + encodeURIComponent(id) : '') + (tool ? '/' + tool : '')
    if (isUtility(target)) {
      setSheet(null)
      if (utility) {
        history.replaceState(history.state, '', '#' + next)
        navigate(route())
        warn('')
        return
      }
    } else edit(null)
    if (route().page === 'setup') location.replace('#' + next)
    else location.hash = next
  }
  function closeSettings() {
    if (history.state?.returnTo) history.back()
    else location.replace('#inbox')
  }
  function focusSurface(target: 'project' | 'page' | 'thread' | 'inbox', id?: string, tool?: ToolTab) {
    // Focusing a neighboring surface is not a navigation: do not dismiss its just-opened sheet.
    history.replaceState(
      null,
      '',
      '#' + target + (id ? '/' + encodeURIComponent(id) : '') + (tool ? '/' + tool : ''),
    )
    limit.current = 100
    navigate({ page: target, current: id, focus: undefined, tool })
    warn('')
    void refresh()
  }
  async function execute(command: Command) {
    if (sending.current) return ''
    sending.current = true
    setBusy(true)
    warn('')
    try {
      const url = command.type === 'message.send' && command.images ? '/api/message-images' : '/api/commands'
      const response = await fetch(url, {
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
      if (command.type === 'session.add' || command.type === 'project.session') drafts.current.add(result.id)
      return result.id as string
    } catch {
      if (command.type === 'message.send') {
        if (await confirmDelivery(command)) {
          await refresh()
          return command.request
        }
        warn(
          '전송 여부를 확인하지 못했습니다. 입력한 내용은 그대로 두었습니다. 연결이 복구되면 대화 기록을 확인하세요.',
        )
      } else warn('결과를 확인하지 못했습니다. 다시 보내기 전에 작업 기록을 확인하세요.')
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
        historyThread: state.historyThread,
        connected,
        refresh,
        page,
        sheet,
        current,
        focus,
        tool,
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
      <Hints />
      {page === 'setup' && <ContextMenus />}
      <UpdateManager>
        <Notifications connected={connected} />
        {page === 'setup' ? (
          <Setup connected={connected} />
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
                  <OrbitBrand />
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
                </button>
              </div>
            )}
            <WorkspaceProvider key={state.mode} focusSurface={focusSurface} discardDrafts={discardDrafts}>
              <ContextMenus />
              <Sidebar
                mode={mode}
                selectList={selectList}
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
              <Workbench
                key={project ? 'workspace:' + project.id : page + '-' + current}
                thread={thread}
                project={project}
                sidebarOpen={open}
                compact={compact}
                collapsedLeftWidth={Math.max(0, collapsedLeftWidth - ACTIVITY_WIDTH)}
                toggleSidebar={() => toggleSidebar()}
                connected={connected}
                onRefresh={refresh}
                windowLabel={page === 'history' ? labels[page] : workPage?.name || current || labels[page]}
              >
                {project ? <ProjectWorkspace /> : <Body />}
              </Workbench>
            </WorkspaceProvider>
            {!utility && sheet && <Forms sheet={sheet} key={sheet.kind} />}
          </div>
        )}
        {utility && <UtilityLayer key={active.page} active={active} />}
      </UpdateManager>
    </Context.Provider>
  )
}
// Suppress the browser menu even while the application is connecting.
window.addEventListener('contextmenu', (event) => event.preventDefault())
import { recoverDrafts } from '../plugins/threads/chat.tsx'
import { recoveredThreads } from '../plugins/threads/draft-store.ts'
void recoverDrafts().finally(() => createRoot(document.getElementById('root')!).render(<App />))
