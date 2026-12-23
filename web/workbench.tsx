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
import { createPortal } from 'react-dom'
import { MessageSquare, Search, Minimize2, Maximize2, PanelLeft, PanelRight, Plus, X } from 'lucide-react'
import { Icon, useOrbit } from './ui.tsx'
import { ProjectMark } from './marks.tsx'
import { preference, mac } from './device.tsx'
import { webHost, type Target } from './host.ts'
import { availablePanels, type Panel as Tool } from '../shared/plugins.ts'

type Tab = { page: 'project'; id: string }
export function WindowTabs({
  label,
  toggle,
  controls,
}: {
  label: string
  toggle: () => void
  controls: (el: HTMLDivElement | null) => void
}) {
  const { page, current, state, go, edit, sheet } = useOrbit()
  const [tabs, update] = useState<Tab[]>([])
  const strip = useRef<HTMLDivElement>(null)
  const drag = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const node = drag.current
    const bridge = mac
    if (!bridge || !node || sheet) return
    const sync = () => {
      const box = node.getBoundingClientRect()
      void bridge.postMessage({ grip: [box.left, box.right] }).catch(() => {})
    }
    const resize = new ResizeObserver(sync)
    resize.observe(node)
    resize.observe(document.documentElement)
    sync()
    return () => {
      resize.disconnect()
      void bridge.postMessage({ grip: [0, 0] }).catch(() => {})
    }
  }, [!!sheet])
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
      <Icon label="사이드바 전환" onClick={toggle}>
        <PanelLeft />
      </Icon>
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
              const project = state.projects.find((p) => p.id === tab.id)
              if (!project) return null
              const name = project.id
              return (
                <div className={'work-tab' + (i === selected ? ' selected' : '')} key={tab.page + tab.id}>
                  <button
                    className="plain"
                    aria-current={i === selected ? 'page' : undefined}
                    onClick={() => go(tab.page, tab.id)}
                    title={name}
                  >
                    <ProjectMark project={project} />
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
      <div className="window-controls" ref={controls} />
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
export function Workbench({
  thread,
  project,
  controls,
  children,
}: Target & { controls: HTMLDivElement | null; children: ReactNode }) {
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
    setPanel(
      terminal ? 'terminal' : !enabled || innerWidth < 1100 || preference('panel') === 'off' ? null : home,
    )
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
  const [width, size] = useState(() => Number(preference('width')) || 314)
  const [toolWidth, sizeTool] = useState(() => Number(preference('toolWidth')) || 500)
  const available = availablePanels(!!project, !!thread && !thread.archived)
  const actions = available.filter((p) => 'toolbar' in p && p.toolbar)
  useLayoutEffect(() => {
    if (panel && !available.some((p) => p.id === panel)) {
      setPanel(home)
      expand(false)
    }
    keep((previous) => previous.filter((id) => available.some((p) => p.id === id)))
  }, [thread?.id, thread?.archived, project?.id])
  const isTool = actions.some((p) => p.id === panel)
  const [room, setRoom] = useState(0)
  useLayoutEffect(() => {
    const el = frame.current
    if (!el || !enabled) return
    const measure = () => setRoom(el.clientWidth)
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    measure()
    return () => observer.disconnect()
  }, [enabled])
  function select(tab: Tool | null) {
    const item = available.find((p) => p.id === tab)
    if (tab && !item) return
    if (item && 'retain' in item && item.retain)
      keep((ids) => (ids.includes(item.id) ? ids : [...ids, item.id]))
    if (!tab) expand(false)
    if (thread && tab === 'terminal') chooseSurface(thread.id, 'terminal')
    setPanel(tab)
    if (innerWidth >= 1100) preference('panel', tab ? 'on' : 'off')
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
        select(panel ? null : home)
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
  function resize(next: number) {
    const px = Math.round(Math.max(285, Math.min(next, room - 365)))
    if (isTool) sizeTool(px)
    else size(px)
    preference(isTool ? 'toolWidth' : 'width', String(px))
  }
  const dockWidth = Math.max(285, Math.min(room - 365, isTool ? toolWidth : width))
  return (
    <div className={'stage' + (panel ? ' showing' : '') + (wide ? ' expanded' : '')} ref={frame}>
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
      {controls &&
        enabled &&
        createPortal(
          <>
            {thread && (
              <Icon label="현재 대화에서 찾기" onClick={() => edit({ kind: 'search', thread: thread.id })}>
                <Search />
              </Icon>
            )}
            {thread && panel === 'terminal' && (
              <Icon label="채팅으로 전환" onClick={() => select(null)}>
                <MessageSquare />
              </Icon>
            )}
            {actions.map(({ id, title }) => {
              const Symbol = webHost.get('panel', id).icon
              const held = retained.includes(id)
              return (
                <Icon
                  key={id}
                  label={held ? title + ' (세션 유지 중)' : title}
                  aria-pressed={panel === id}
                  className={'icon' + (held && panel !== id ? ' retained' : '')}
                  onClick={() => select(panel === id ? null : id)}
                >
                  <Symbol />
                </Icon>
              )
            })}
            <Icon
              label={(panel ? '우측 패널 닫기' : '우측 패널 열기') + ' (' + keyLabel(binding('panel')) + ')'}
              aria-pressed={!!panel}
              onClick={() => select(panel ? null : home)}
            >
              <PanelRight />
            </Icon>
          </>,
          controls,
        )}
      <div className="content">{children}</div>
      {enabled && (
        <section className="dock" hidden={!panel} aria-label="우측 패널" style={{ width: dockWidth }}>
          <div
            className="resize"
            role="separator"
            tabIndex={0}
            aria-label="우측 패널 너비"
            aria-orientation="vertical"
            aria-valuemin={285}
            aria-valuemax={Math.max(285, room - 365)}
            aria-valuenow={dockWidth}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId) && frame.current)
                resize(frame.current.getBoundingClientRect().right - e.clientX)
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                e.preventDefault()
                resize(dockWidth + (e.key === 'ArrowLeft' ? 20 : -20))
              }
            }}
            onDoubleClick={() => resize(isTool ? 500 : 314)}
          />
          <header className="dock-tools">
            <div className="dock-tabs" role="tablist" aria-label="패널 보기">
              {available.map(({ id, title: label }) => {
                const Symbol = webHost.get('panel', id).icon
                const activeTab = panel === id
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
                      (retained.includes(id) && !activeTab ? ' retained' : '')
                    }
                    onClick={() => select(id)}
                  >
                    <Symbol />
                    {activeTab && <span>{label}</span>}
                  </button>
                )
              })}
            </div>
            {panel === 'terminal' && (
              <Icon
                label="터미널 연결 종료"
                onClick={() => {
                  if (!confirmEnd('terminal')) return
                  keep((ids) => ids.filter((id) => id !== 'terminal'))
                  select(null)
                }}
              >
                <X />
              </Icon>
            )}
            <Icon
              className="icon enlarge"
              label={wide ? '분할 보기' : '패널 확대'}
              onClick={() => expand(!wide)}
            >
              {wide ? <Minimize2 /> : <Maximize2 />}
            </Icon>
            <Icon className="icon dock-close-mobile" label="패널 접기 (⌘J)" onClick={() => select(null)}>
              <X />
            </Icon>
          </header>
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
        </section>
      )}
    </div>
  )
}
