import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { openingSurface } from '../shared/preferences.ts'
import {
  binding,
  keyLabel,
  lastSurface,
  requestedSurface,
  opened,
  chooseSurface,
  matches,
  currentDevice,
} from './preferences.ts'
import { MessageSquare, Search, Minimize2, Maximize2, Plus, X } from 'lucide-react'
import { ErrorNote, Icon, useOrbit } from './ui.tsx'
import { UpdateNotice } from './update.tsx'
import { ProjectMark } from './marks.tsx'
import { preference } from './device.tsx'
import { SidebarToggleIcon, useNativeGrip } from './chrome.tsx'
import { webHost, type Target } from './host.ts'
import { availablePanels, type Panel as Tool } from '../shared/plugins.ts'

type Tab = { page: 'project'; id: string }
let persistedTabs: Tab[] = []

const shortTabLabels: Record<string, string> = {
  info: '정보',
  files: '파일',
  history: '기록',
  browser: '브라우저',
  terminal: '터미널',
}

export function WindowTabs({
  label,
  sidebarOpen,
  compact,
  collapsedLeftWidth,
  toggleSidebar,
  controls,
  gripActive,
}: {
  label: string
  sidebarOpen: boolean
  compact: boolean
  collapsedLeftWidth: number
  toggleSidebar: () => void
  controls?: ReactNode
  gripActive: boolean
}) {
  const { page, current, state, go, edit, sheet } = useOrbit()
  const [tabs, setTabs] = useState<Tab[]>(() => persistedTabs)
  const strip = useRef<HTMLDivElement>(null)
  const drag = useRef<HTMLSpanElement>(null)

  function update(next: Tab[] | ((prev: Tab[]) => Tab[])) {
    setTabs((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next
      persistedTabs = resolved
      return resolved
    })
  }

  useNativeGrip(drag, gripActive && !sheet)

  const inTask = !!current && page === 'project'
  const conversation = page === 'thread' ? state.threads.find((t) => t.id === current) : undefined
  const selected = tabs.findIndex((t) => t.page === page && t.id === current)
  useLayoutEffect(() => {
    if (!inTask) return
    if (selected === -1) update((prev) => [...prev.slice(-9), { page, id: current }])
    else
      strip.current
        ?.querySelector('[aria-current=page]')
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [page, current, selected])

  function close(i: number) {
    const next = tabs.filter((_, j) => i !== j)
    update(next)
    if (i === selected) {
      const target = next[Math.min(i, next.length - 1)]
      if (target) go(target.page, target.id)
      else go('inbox')
    }
  }
  const project = page === 'project' ? current : state.threads.find((t) => t.id === current)?.project
  return (
    <header className="topbar">
      {compact ? (
        <button
          type="button"
          className="sidebar-toggle"
          aria-label="사이드바 전환"
          aria-expanded={sidebarOpen}
          onClick={toggleSidebar}
        >
          <SidebarToggleIcon side="left" />
        </button>
      ) : (
        <span
          className="collapsed-header-spacer"
          style={{ width: sidebarOpen ? 0 : Math.max(0, collapsedLeftWidth - 8) }}
          aria-hidden
        />
      )}
      {!inTask && <b className="window-label truncate">{conversation?.name ?? label}</b>}
      {conversation && (
        <Icon
          label={project ? '프로젝트 대화 추가' : '새 세션'}
          onClick={() => edit({ kind: 'session', project: project ?? undefined })}
        >
          <Plus />
        </Icon>
      )}
      {!inTask && tabs.length > 0 && <span className="topbar-sep" aria-hidden />}
      {(inTask || tabs.length > 0) && (
        <>
          <div className="work-tabs" ref={strip}>
            {tabs.map((tab, i) => {
              const proj = state.projects.find((p) => p.id === tab.id)
              if (!proj) return null
              const name = proj.id
              return (
                <div className={'work-tab' + (i === selected ? ' selected' : '')} key={tab.page + tab.id}>
                  <button
                    type="button"
                    className="plain"
                    aria-current={i === selected ? 'page' : undefined}
                    onClick={() => go(tab.page, tab.id)}
                    title={name}
                  >
                    <ProjectMark project={proj} />
                    <span className="truncate">{name}</span>
                  </button>
                  <Icon label={name + ' 탭 닫기'} onClick={() => close(i)}>
                    <X />
                  </Icon>
                </div>
              )
            })}
          </div>
          {inTask && <div className="single-title truncate">{label}</div>}
          {inTask && (
            <Icon
              label={project ? '프로젝트 대화 추가' : '새 세션'}
              onClick={() => edit({ kind: 'session', project: project ?? undefined })}
            >
              <Plus />
            </Icon>
          )}
        </>
      )}
      <span ref={drag} className="drag-zone" aria-hidden />
      {controls && <div className="window-controls">{controls}</div>}
    </header>
  )
}

function SurfacePrompt({ name, choose }: { name: string; choose: (terminal: boolean) => void }) {
  const popup = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = popup.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={popup}
      aria-labelledby="surface-title"
      onCancel={(e) => {
        e.preventDefault()
        choose(false)
      }}
    >
      <h2 id="surface-title">{name} 열기</h2>
      <p>어느 쪽을 선택해도 같은 Pi 대화에서 이어집니다.</p>
      <div className="actions">
        <button onClick={() => choose(false)}>채팅으로 열기</button>
        <button onClick={() => choose(true)}>터미널로 열기</button>
      </div>
    </dialog>
  )
}

const MIN_DOCK_WIDTH = 264
const DEFAULT_DOCK_WIDTH = 340
const DEFAULT_TOOL_WIDTH = 500

export function Workbench({
  thread,
  project,
  sidebarOpen,
  compact,
  collapsedLeftWidth,
  toggleSidebar,
  connected,
  onRefresh,
  windowLabel,
  children,
}: Target & {
  sidebarOpen: boolean
  compact: boolean
  collapsedLeftWidth: number
  toggleSidebar: () => void
  connected: boolean
  onRefresh: () => void
  windowLabel: string
  children: ReactNode
}) {
  const { sheet, state, edit, focus } = useOrbit()
  const initialSurface = () =>
    thread && !focus
      ? openingSurface(state, thread, lastSurface(thread.id), requestedSurface(thread.id))
      : ('chat' as const)
  const [initial] = useState(initialSurface)
  const [owner, setOwner] = useState(thread?.id)
  const startTerminal = initial === 'terminal'
  const [choosing, ask] = useState(initial === 'ask')
  const enabled = !!(thread || project)
  const home: Tool = thread ? 'info' : 'files'
  const [panel, setPanel] = useState<Tool | null>(() =>
    startTerminal ? 'terminal' : !enabled || innerWidth < 1100 || preference('panel') === 'off' ? null : home,
  )
  const lastTab = useRef<Tool>(startTerminal ? 'terminal' : home)
  const [wide, expand] = useState(startTerminal)
  const [retained, keep] = useState<Tool[]>(startTerminal ? ['terminal'] : [])

  // The workspace stays mounted across tab changes. Reset thread-bound state before any
  // retained socket can render under a different conversation.
  if (owner !== thread?.id) {
    const surface = initialSurface()
    const terminal = surface === 'terminal'
    setOwner(thread?.id)
    ask(surface === 'ask')
    expand(terminal)
    keep(terminal ? ['terminal'] : [])
    const next = terminal
      ? 'terminal'
      : !enabled || innerWidth < 1100 || preference('panel') === 'off'
        ? null
        : home
    setPanel(next)
    lastTab.current = next ?? home
  }

  useEffect(() => {
    if (thread) opened(thread.id)
  }, [thread?.id])
  useEffect(() => {
    if (!focus) return
    expand(false)
    setPanel(null)
  }, [focus])
  useEffect(() => {
    if (!thread || thread.archived || focus || choosing) return
    chooseSurface(thread.id, panel === 'terminal' ? 'terminal' : 'chat')
  }, [thread?.id, thread?.archived, panel, focus, choosing])

  const frame = useRef<HTMLDivElement>(null)
  const wideDrag = useRef<HTMLSpanElement>(null)
  useNativeGrip(wideDrag, wide && !!panel && !sheet)

  const [width, size] = useState(() => Number(preference('width')) || DEFAULT_DOCK_WIDTH)
  const [toolWidth, sizeTool] = useState(() => Number(preference('toolWidth')) || DEFAULT_TOOL_WIDTH)
  const [dockResizing, setDockResizing] = useState(false)
  const available = availablePanels(!!project, !!thread && !thread.archived)
  const actions = available.filter((p) => 'toolbar' in p && p.toolbar)

  useLayoutEffect(() => {
    if (panel && !available.some((p) => p.id === panel)) {
      setPanel(home)
      lastTab.current = home
      expand(false)
    }
    keep((previous) => previous.filter((id) => available.some((p) => p.id === id)))
  }, [thread?.id, thread?.archived, project?.id])

  useEffect(() => {
    if (!dockResizing) return
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    return () => {
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }
  }, [dockResizing])

  const activeOrLast = panel ?? lastTab.current
  const isTool = actions.some((p) => p.id === activeOrLast)
  const [room, setRoom] = useState(() => innerWidth)
  useLayoutEffect(() => {
    const el = frame.current
    if (!el) return
    const measure = () => setRoom(el.clientWidth)
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    measure()
    return () => observer.disconnect()
  }, [enabled])

  function select(tab: Tool | null) {
    const item = available.find((p) => p.id === tab)
    if (tab && !item) return
    if (item) {
      lastTab.current = item.id
      if (('retain' in item && item.retain) || item.id === 'terminal')
        keep((ids) => (ids.includes(item.id) ? ids : [...ids, item.id]))
    }
    if (!tab) expand(false)
    if (thread && tab === 'terminal') chooseSurface(thread.id, 'terminal')
    setPanel(tab)
    if (innerWidth >= 1100) preference('panel', tab ? 'on' : 'off')
  }

  function restorePanel() {
    const candidate = available.some((p) => p.id === lastTab.current) ? lastTab.current : home
    select(candidate)
  }

  useEffect(() => {
    if (!enabled || sheet || choosing) return
    function key(e: KeyboardEvent) {
      if (thread && !thread.archived && matches(e, 'surface')) {
        e.preventDefault()
        if (panel === 'terminal') select(null)
        else {
          select('terminal')
          expand(true)
        }
      }
      if (thread && !thread.archived && matches(e, 'browser')) {
        e.preventDefault()
        select('browser')
      }
      if (matches(e, 'panel')) {
        e.preventDefault()
        if (panel) select(null)
        else restorePanel()
      }
      if (e.key === 'Escape' && panel && innerWidth <= 760 && !(e.target instanceof HTMLInputElement))
        select(null)
    }
    function open(e: Event) {
      const id = (e as CustomEvent).detail
      if (available.some((a) => ('slash' in a || id === 'files') && a.id === id)) select(id)
    }
    function reveal() {
      expand(false)
      setPanel(null)
    }
    window.addEventListener('orbit-refocus', reveal)
    window.addEventListener('orbit-panel', open)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('orbit-refocus', reveal)
      window.removeEventListener('orbit-panel', open)
    }
  }, [enabled, sheet, panel, home, thread?.id, thread?.archived, !!project, choosing])

  function confirmEnd(id: Tool) {
    return (
      !(
        id === 'terminal' &&
        thread &&
        currentDevice().confirmClose &&
        state.runs.some((r) => r.thread === thread.id && ['running', 'starting', 'queued'].includes(r.phase))
      ) || confirm('터미널 연결을 닫을까요? 실행 중인 작업은 계속됩니다.')
    )
  }

  const maxDock = Math.max(MIN_DOCK_WIDTH, room - 340)
  function resize(next: number) {
    const px = Math.round(Math.max(MIN_DOCK_WIDTH, Math.min(next, maxDock)))
    if (isTool) sizeTool(px)
    else size(px)
    preference(isTool ? 'toolWidth' : 'width', String(px))
  }
  const dockWidth = Math.max(MIN_DOCK_WIDTH, Math.min(maxDock, isTool ? toolWidth : width))
  const showAllTabLabels = wide || dockWidth >= 356 || available.length <= 3
  const dockOpen = enabled && !!panel

  const topbarControls = enabled ? (
    <>
      {thread && (
        <Icon label="현재 대화에서 찾기" onClick={() => edit({ kind: 'search', thread: thread.id })}>
          <Search />
        </Icon>
      )}
      {!dockOpen &&
        actions.map(({ id, title }) => {
          const Symbol = webHost.get('panel', id).icon
          const held = retained.includes(id)
          return (
            <Icon
              key={id}
              label={held ? title + ' (세션 유지 중)' : title}
              className={'icon' + (held ? ' retained' : '')}
              onClick={() => select(id)}
            >
              <Symbol />
            </Icon>
          )
        })}
      {!dockOpen && (
        <button
          type="button"
          className="sidebar-toggle"
          aria-label={'우측 패널 열기 (' + keyLabel(binding('panel')) + ')'}
          aria-expanded={false}
          title={'우측 패널 열기 (' + keyLabel(binding('panel')) + ')'}
          onMouseDown={(e) => e.preventDefault()}
          onClick={restorePanel}
        >
          <SidebarToggleIcon side="right" />
          {retained.length > 0 && <span className="toggle-dot" aria-label="유지 중인 세션 있음" />}
        </button>
      )}
    </>
  ) : undefined

  return (
    <div
      className={
        'stage-shell' +
        (dockOpen ? ' dock-open' : '') +
        (wide && dockOpen ? ' dock-wide' : '') +
        (!sidebarOpen && !compact ? ' left-collapsed' : '')
      }
      ref={frame}
    >
      {choosing && thread && !focus && !thread.archived && (
        <SurfacePrompt
          name={thread.name}
          choose={(terminal) => {
            ask(false)
            if (terminal) {
              select('terminal')
              expand(true)
            }
          }}
        />
      )}
      <main className="workspace-main" inert={(sidebarOpen && compact) || (wide && dockOpen) || undefined}>
        <WindowTabs
          label={windowLabel}
          sidebarOpen={sidebarOpen}
          compact={compact}
          collapsedLeftWidth={collapsedLeftWidth}
          toggleSidebar={toggleSidebar}
          controls={topbarControls}
          gripActive={!(wide && dockOpen)}
        />
        <div className="workspace-card">
          {!connected && (
            <div className="error" role="status">
              서버에 다시 연결하는 중입니다.<button onClick={onRefresh}>새로고침</button>
            </div>
          )}
          <UpdateNotice />
          {!sheet && <ErrorNote />}
          <div className="content">{children}</div>
        </div>
      </main>
      {enabled && (
        <aside
          className={
            'dock-shell' +
            (dockOpen ? ' is-open' : ' is-collapsed') +
            (wide && dockOpen ? ' is-wide' : '') +
            (dockResizing ? ' is-resizing' : '')
          }
          aria-label="우측 패널"
          inert={!dockOpen || undefined}
          aria-hidden={!dockOpen || undefined}
          style={
            !compact && !(wide && dockOpen)
              ? ({ '--dock-width': dockWidth + 'px' } as React.CSSProperties)
              : undefined
          }
        >
          {!compact && dockOpen && !wide && (
            <div
              className="dock-resize-seam"
              role="separator"
              tabIndex={0}
              aria-label="우측 패널 너비"
              aria-orientation="vertical"
              aria-valuemin={MIN_DOCK_WIDTH}
              aria-valuemax={maxDock}
              aria-valuenow={dockWidth}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId)
                setDockResizing(true)
              }}
              onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId) && frame.current)
                  resize(frame.current.getBoundingClientRect().right - e.clientX)
              }}
              onPointerUp={() => setDockResizing(false)}
              onPointerCancel={() => setDockResizing(false)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                  e.preventDefault()
                  resize(dockWidth + (e.key === 'ArrowLeft' ? 20 : -20))
                }
              }}
              onDoubleClick={() => resize(isTool ? DEFAULT_TOOL_WIDTH : DEFAULT_DOCK_WIDTH)}
            />
          )}
          <div className="dock-inner">
            <header className="dock-header">
              {wide && (
                <>
                  {compact ? (
                    <button
                      type="button"
                      className="sidebar-toggle"
                      aria-label="사이드바 전환"
                      aria-expanded={sidebarOpen}
                      onClick={toggleSidebar}
                    >
                      <SidebarToggleIcon side="left" />
                    </button>
                  ) : (
                    <span
                      className="collapsed-header-spacer"
                      style={{ width: sidebarOpen ? 0 : Math.max(0, collapsedLeftWidth - 8) }}
                      aria-hidden
                    />
                  )}
                  <b className="window-label truncate">{thread?.name ?? windowLabel}</b>
                  {thread && panel === 'terminal' && (
                    <button
                      type="button"
                      className="plain dock-chat-return"
                      onClick={() => select(null)}
                    >
                      <MessageSquare />
                      <span>채팅으로 전환</span>
                    </button>
                  )}
                  <span ref={wideDrag} className="drag-zone" aria-hidden />
                </>
              )}
              <div className="dock-tabs" role="tablist" aria-label="패널 보기">
                {available.map(({ id, title: label }) => {
                  const Symbol = webHost.get('panel', id).icon
                  const activeTab = panel === id
                  const shortLabel = shortTabLabels[id] ?? label
                  const showLabel = activeTab || showAllTabLabels
                  return (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={activeTab}
                      aria-label={label + ' 패널'}
                      title={label}
                      className={
                        'plain dock-tab' +
                        (activeTab ? ' active' : '') +
                        (showLabel ? ' labeled' : ' compact-icon') +
                        (retained.includes(id) && !activeTab ? ' retained' : '')
                      }
                      onClick={() => select(id)}
                    >
                      <Symbol />
                      {showLabel && <span>{shortLabel}</span>}
                    </button>
                  )
                })}
              </div>
              <div className="dock-header-actions">
                <Icon
                  className="icon enlarge"
                  label={wide ? '분할 보기' : '패널 확대'}
                  onClick={() => expand(!wide)}
                >
                  {wide ? <Minimize2 /> : <Maximize2 />}
                </Icon>
                <button
                  type="button"
                  className="sidebar-toggle"
                  aria-label={'우측 패널 닫기 (' + keyLabel(binding('panel')) + ')'}
                  aria-expanded={dockOpen}
                  title={'우측 패널 닫기 (' + keyLabel(binding('panel')) + ')'}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => select(null)}
                >
                  <SidebarToggleIcon side="right" />
                </button>
              </div>
            </header>
            <div className="dock-panel-card">
              {available.map(({ id }) => {
                const held = retained.includes(id)
                if (panel !== id && !held) return null
                return (
                  <div
                    key={id + ':' + (thread?.id ?? '')}
                    className={held ? 'retained-panel' : 'dock-body'}
                    hidden={panel !== id}
                  >
                    {webHost.get('panel', id).render({
                      thread,
                      project,
                      select,
                      close: () => {
                        if (!confirmEnd(id)) return
                        keep((ids) => ids.filter((t) => t !== id))
                        if (panel === id) select(null)
                      },
                    })}
                  </div>
                )
              })}
            </div>
          </div>
        </aside>
      )}
    </div>
  )
}
