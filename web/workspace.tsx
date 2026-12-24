import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  ArrowLeftRight,
  Columns2,
  Rows2,
  Search,
  Plus,
  X,
  MessagesSquare,
  Files,
  FolderClosed,
  Ellipsis,
  Globe,
  TerminalSquare,
} from 'lucide-react'
import {
  address,
  arrange,
  dropEdge,
  type Edge,
  type ToolTab,
  windowTargets,
  windowLayout,
  moveTab,
  type Destination,
  type LayoutAction,
  type Layout,
} from '../shared/layout.ts'
import { webHost } from './host.ts'
import { text as statusLabel } from './locale.ts'
import { tabStatuses } from '../shared/sidebar.ts'
import { askConfirm } from './confirm.ts'
import { currentDevice, matches } from './preferences.ts'
import { engineNames, forThread } from '../shared/preferences.ts'
import { openMenu, type Action } from './context-menu.tsx'
import { createPortal } from 'react-dom'
import { AgentMark, TabChoices } from './tab-choices.tsx'
import { sessionTabs } from '../shared/session-tabs.ts'
import { type View } from '../shared/model.ts'
import { AppIcon } from '../plugins/studio/icons.tsx'
import { Context, Icon, useOrbit } from './ui.tsx'
import { ProjectMark } from './marks.tsx'
import { Body } from './screens.tsx'
import { preference } from './device.tsx'
import './workspace.css'

function load(key: string): unknown {
  try {
    return JSON.parse(preference(key) ?? 'null')
  } catch {
    return null
  }
}
const symbols = {
  terminal: TerminalSquare,
  shell: TerminalSquare,
  browser: Globe,
  project: FolderClosed,
  thread: MessagesSquare,
  page: Files,
}

function Surface({
  target,
  active,
  activate,
  hidden,
}: {
  target: Destination
  active: boolean
  activate: () => void
  hidden: boolean
}) {
  const root = useOrbit()
  const [depth, extend] = useState(100)
  const [data, set] = useState<View>()
  const [error, fail] = useState(false)
  const chat = target.page === 'thread' && !target.tool
  const { change, drag, layout, width } = useWindowTabs()
  const [edge, highlight] = useState<Edge>()
  const key = address(target)
  const thread = root.state.threads.find((t) => t.id === target.id)
  const anchor =
    drag !== key ? key : (layout?.visible.find((k) => k !== key) ?? layout?.tabs.findLast((k) => k !== key))
  const dropping = !!drag && !!anchor && !!layout?.tabs.includes(drag)
  const direction = (e: React.DragEvent) => {
    const rect = e.currentTarget.getBoundingClientRect()
    return dropEdge((e.clientX - rect.x) / rect.width, (e.clientY - rect.y) / rect.height, width < 690)
  }
  useEffect(() => {
    highlight(undefined)
  }, [drag])
  // The root API window follows the URL. A second chat has an independent history cursor.
  useEffect(() => {
    if (!chat) return
    if (active) {
      if (root.historyThread === target.id) {
        set(root.state)
        fail(false)
      }
      return
    }
    const abort = new AbortController()
    fetch('/api/state?' + new URLSearchParams({ thread: target.id, limit: String(depth) }), {
      headers: { 'X-Orbit-Client': '1' },
      signal: abort.signal,
    })
      .then(async (r) => {
        if (!r.ok) throw Error()
        return (await r.json()) as View
      })
      .then((view) => {
        if (!abort.signal.aborted) {
          set(view)
          fail(false)
        }
      })
      .catch(() => {
        if (!abort.signal.aborted) fail(true)
      })
    return () => abort.abort()
  }, [chat, active, target.id, depth, root.state])
  const secondary = chat && !active
  // Pointer-down changes focus before click. Keep this pane's history until the new URL has loaded.
  const useCached = chat && (secondary || root.historyThread !== target.id)
  const state = useCached && data ? { ...root.state, runs: data.runs, earlier: data.earlier } : root.state
  return (
    <section
      className={'ws-surface' + (active ? ' focused' : '') + (target.tool ? ' ws-tool' : '')}
      hidden={hidden}
      data-drop={dropping ? edge : undefined}
      onDragOver={(e) => {
        if (dropping) {
          e.preventDefault()
          e.dataTransfer.dropEffect = 'move'
          highlight(direction(e))
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) highlight(undefined)
      }}
      onDrop={(e) => {
        if (!drag) return
        e.preventDefault()
        highlight(undefined)
        if (dropping && anchor) change({ type: 'drop', key: drag, anchor, edge: direction(e) })
      }}
      aria-label={target.label + ' 작업 영역'}
      onPointerDownCapture={activate}
      onFocusCapture={activate}
    >
      <Context.Provider
        value={{
          ...root,
          state,
          page: target.page,
          current: target.id,
          tool: target.tool,
          passive: !active,
          earlier: secondary ? () => extend((v) => v + 100) : root.earlier,
        }}
      >
        {target.tool ? (
          webHost.get('panel', target.tool === 'shell' ? 'terminal' : target.tool).render({
            thread,
            project: root.state.projects.find((p) => p.id === thread?.project),
            select: () => {},
            close: () => change({ type: 'close', key }),
          })
        ) : secondary && error ? (
          <p role="alert">대화를 다시 열어 주세요.</p>
        ) : secondary && !data ? (
          <p className="empty">대화 불러오는 중…</p>
        ) : (
          <Body />
        )}
      </Context.Provider>
    </section>
  )
}

type Focus = (page: Destination['page'] | 'inbox', id?: string, tool?: ToolTab) => void
function useWindowWorkspace(focusSurface: Focus) {
  const { state, page, current, go, execute, tool } = useOrbit()
  const targets = useMemo(() => windowTargets(state), [state])
  const base = page + '/' + current
  const here = tool && targets.has(base + '/' + tool) ? base + '/' + tool : base
  const [drag, setDrag] = useState('')
  const project = targets.get(here)?.project
  const storage = 'workspace:1:' + state.mode + ':' + project
  const windowKey = 'tabs:1:' + state.mode
  const [order, setOrder] = useState<unknown>(() => load(windowKey))
  const [recent, save] = useState<{ storage: string; value: Layout & { windowTabs: true } }>()
  const initial = useMemo(() => load(storage), [storage])
  const saved = recent?.storage === storage ? recent.value : initial
  const { tabs, local: available, layout } = windowLayout(order, targets, here, saved)
  const [width, measure] = useState(0)
  const tabKey = JSON.stringify(tabs)
  const key = JSON.stringify(layout)
  useLayoutEffect(() => {
    if (JSON.stringify(order) !== tabKey) setOrder(tabs)
    preference(windowKey, tabKey)
  }, [tabKey, windowKey])
  useLayoutEffect(() => {
    if (!layout) return
    const value = { ...layout, windowTabs: true as const }
    save({ storage, value })
    preference(storage, JSON.stringify(value))
  }, [key, storage])
  function change(action: LayoutAction) {
    if (action.type === 'drop') setDrag('')
    if (action.type === 'move') {
      setOrder(moveTab(tabs, action.key, action.before))
      return
    }
    if (action.type === 'open' && (!layout || !available.has(action.key))) {
      const target = targets.get(action.key)
      if (target) go(target.page, target.id, target.tool)
      return
    }
    if (action.type === 'close') {
      const kept = tabs.filter((k) => k !== action.key)
      setOrder(kept)
      if (!available.has(action.key) || (!layout && action.key !== here)) return
      if (!layout || layout.tabs.length === 1) {
        const target = targets.get(kept[Math.min(tabs.indexOf(action.key), kept.length - 1)])
        if (target) focusSurface(target.page, target.id, target.tool)
        else focusSurface('inbox')
        return
      }
    }
    if (!layout) return
    const next = arrange(layout, action)
    if (action.type === 'reset') setOrder(tabs.filter((k) => !available.has(k) || k === here))
    if (action.type === 'split' && action.key && !tabs.includes(action.key)) setOrder([...tabs, action.key])
    const to = available.get(next.focus)
    if (!to) return
    save({ storage, value: { ...next, windowTabs: true } })
    if (next.focus !== here) focusSurface(to.page, to.id, to.tool)
  }
  async function newSession(thread: string, owner: string | null) {
    const from = location.hash
    const id = await execute(owner ? { type: 'project.session', project: owner } : { type: 'session.add' })
    if (!id || from !== location.hash) return
    // Replace only this window's tab, never the agent's stored session or running work.
    setOrder((prev: unknown) =>
      Array.isArray(prev) ? prev.map((k) => (k === 'thread/' + thread ? 'thread/' + id : k)) : prev,
    )
    focusSurface('thread', id)
  }
  async function closeSession(id: string) {
    const keys = sessionTabs(tabs, id)
    if (!keys.length) return
    const from = location.hash
    if (
      currentDevice().confirmClose &&
      keys.some((key) => ['shell', 'terminal'].includes(targets.get(key)?.tool ?? '')) &&
      !(await askConfirm(
        '대화와 터미널 탭을 닫을까요? 로컬 셸과 CLI는 종료됩니다. Orbit 채팅 작업은 계속됩니다.',
      ))
    )
      return
    if (location.hash !== from) return
    const kept = tabs.filter((key) => !keys.includes(key))
    setOrder(kept)
    if (!keys.includes(here)) return
    const neighbor = layout?.visible.find((key) => !keys.includes(key))
    const index = tabs.slice(0, tabs.indexOf(here)).filter((key) => !keys.includes(key)).length
    const target = targets.get(neighbor ?? kept[Math.min(index, kept.length - 1)])
    if (target) focusSurface(target.page, target.id, target.tool)
    else focusSurface('inbox')
  }
  function dispatch(action: LayoutAction) {
    if (
      action.type === 'close' &&
      ['shell', 'terminal'].includes(targets.get(action.key)?.tool ?? '') &&
      currentDevice().confirmClose
    ) {
      const key = action.key
      const from = location.hash
      void askConfirm('터미널 탭을 닫을까요? 로컬 셸과 CLI는 종료됩니다. Orbit 채팅 작업은 계속됩니다.').then(
        (ok) => {
          if (ok && location.hash === from) change({ type: 'close', key })
        },
      )
      return
    }
    change(action)
  }
  return {
    tabs,
    targets,
    project,
    available,
    here,
    layout,
    change: dispatch,
    closeSession,
    width,
    measure,
    newSession,
    drag,
    setDrag,
  }
}

const WorkspaceContext = createContext<ReturnType<typeof useWindowWorkspace> | null>(null)
export function useWindowTabs() {
  return useContext(WorkspaceContext)!
}
export function WorkspaceProvider({
  children,
  focusSurface,
  discardDrafts,
}: {
  children: ReactNode
  focusSurface: Focus
  discardDrafts: (ids: string[]) => void
}) {
  const value = useWindowWorkspace(focusSurface)
  const previous = useRef<string[]>([])
  useLayoutEffect(() => {
    const open = value.tabs.filter((key) => key.startsWith('thread/')).map((key) => key.split('/')[1])
    const closed = previous.current.filter((id) => !open.includes(id))
    previous.current = open
    if (closed.length) discardDrafts(closed)
  }, [value.tabs, discardDrafts])
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
}

export function WorkspaceTabs({ label, actions }: { label: string; actions: HTMLDivElement | null }) {
  const { state, page, current, edit } = useOrbit()
  const {
    tabs: windowTabs,
    drag,
    setDrag,
    targets,
    project,
    available,
    here,
    layout,
    change: apply,
    width,
  } = useContext(WorkspaceContext)!
  const tabs = layout?.tabs ?? windowTabs
  const statuses = tabStatuses(state)
  const { visible = [], focus = here, axis = 'columns' } = layout ?? {}
  const split = visible.length === 2
  const stacked = axis === 'rows' || width < 690
  const [menu, show] = useState<'open' | 'manage'>()
  const [query, search] = useState('')
  const toolbar = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const conversation = page === 'thread' ? state.threads.find((t) => t.id === current) : undefined
  useLayoutEffect(() => show(undefined), [here])
  const activeIndex = tabs.indexOf(here)
  const { sheet } = useOrbit()
  useEffect(() => {
    function navigate(e: KeyboardEvent) {
      if (sheet || menu || document.querySelector('[aria-modal="true"]')) return
      const delta = matches(e, 'nextTab') ? 1 : matches(e, 'previousTab') ? -1 : 0
      let key: string | undefined
      if (delta && activeIndex >= 0 && tabs.length > 1)
        key = tabs[(activeIndex + delta + tabs.length) % tabs.length]
      else if (split) {
        const index = matches(e, stacked ? 'paneUp' : 'paneLeft')
          ? 0
          : matches(e, stacked ? 'paneDown' : 'paneRight')
            ? 1
            : -1
        key = visible[index]
      }
      if (!key || key === here) return
      e.preventDefault()
      apply({ type: 'open', key })
    }
    window.addEventListener('keydown', navigate)
    return () => window.removeEventListener('keydown', navigate)
  })
  useLayoutEffect(() => {
    const strip = toolbar.current?.querySelector('.ws-tabs')
    const selected = strip?.querySelector('.selected')
    if (!strip || !selected) return
    const reveal = () => selected.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    const resize = new ResizeObserver(reveal)
    resize.observe(strip)
    resize.observe(selected)
    reveal()
    return () => resize.disconnect()
  }, [here, activeIndex])
  useEffect(() => {
    if (!menu) return
    const close = (e: PointerEvent) => {
      if (!toolbar.current?.contains(e.target as Node) && !actions?.contains(e.target as Node))
        show(undefined)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') show(undefined)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', escape)
      // The field that held focus goes away with the menu. Hand focus back unless another control took it.
      const button = opener.current
      if (document.activeElement === document.body && button?.isConnected)
        button.focus({ preventScroll: true })
    }
  }, [menu, actions])
  function change(action: LayoutAction) {
    show(undefined)
    apply(action)
  }
  const order = tabs.indexOf(focus)
  const other = layout?.tabs.findLast((k) => k !== focus) ?? [...available.keys()].find((k) => k !== focus)
  function separate(direction: Layout['axis']) {
    if (!other) return
    change({ type: 'split', axis: direction, key: split ? undefined : other })
  }
  function open(which: typeof menu) {
    search('')
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    show(menu === which ? undefined : which)
  }
  return (
    <>
      {!layout && !targets.has(here) && (
        <b className="window-label truncate">{conversation?.name ?? label}</b>
      )}
      {!layout && conversation && (
        <Icon label="새 대화" onClick={() => edit({ kind: 'session' })}>
          <Plus />
        </Icon>
      )}
      {!layout && tabs.length > 0 && <span className="topbar-sep" aria-hidden />}
      {tabs.length > 0 && (
        <div className="ws-toolbar" ref={toolbar}>
          <div
            className="ws-tabs"
            role="navigation"
            aria-label="작업 탭"
            onDragOver={(e) => {
              if (drag) e.preventDefault()
            }}
            onDrop={(e) => {
              if (drag) {
                e.preventDefault()
                change({ type: 'move', key: drag, before: null })
                setDrag('')
              }
            }}
          >
            {tabs.map((k) => {
              const t = targets.get(k)!,
                Symbol = symbols[t.tool ?? t.page]
              const thread = t.page === 'thread' && state.threads.find((thread) => thread.id === t.id)
              const engine =
                thread && thread.kind !== 'room' && (!t.tool || t.tool === 'terminal')
                  ? forThread(state, thread).engine
                  : undefined
              const status =
                t.page === 'thread' && t.tool !== 'browser' && t.tool !== 'shell'
                  ? statuses.get(t.id)
                  : undefined
              return (
                <div
                  key={k}
                  data-tool={t.tool}
                  data-thread={t.page === 'thread' ? t.id : undefined}
                  data-project={t.page === 'project' ? t.id : undefined}
                  className={'ws-tab' + (k === here ? ' selected' : visible.includes(k) ? ' visible' : '')}
                  onContextMenu={(e) => {
                    const actions: Action[] = []
                    if (k !== here) actions.push(['탭 열기', () => change({ type: 'open', key: k })])
                    if (thread && thread.kind === 'project' && !t.tool)
                      actions.push(['이름 변경', () => edit({ kind: 'rename', thread })])
                    const anchor =
                      k === here
                        ? (visible.find((key) => key !== k) ?? tabs.findLast((key) => key !== k))
                        : here
                    if (layout && anchor) {
                      if (width >= 690)
                        actions.push([
                          '오른쪽으로 분할',
                          () => change({ type: 'drop', key: k, anchor, edge: 'right' }),
                        ])
                      actions.push([
                        '아래로 분할',
                        () => change({ type: 'drop', key: k, anchor, edge: 'bottom' }),
                      ])
                    }
                    if (split) actions.push(['분할 해제', () => change({ type: 'join' })])
                    actions.push(['탭 닫기', () => change({ type: 'close', key: k })])
                    openMenu(e.nativeEvent, actions)
                  }}
                  draggable
                  onDragStart={(e) => {
                    setDrag(k)
                    e.dataTransfer.effectAllowed = 'move'
                    e.dataTransfer.setData('application/x-orbit-tab', k)
                  }}
                  onDragEnd={() => setDrag('')}
                  onDrop={(e) => {
                    if (!drag) return
                    e.preventDefault()
                    e.stopPropagation()
                    const box = e.currentTarget.getBoundingClientRect()
                    change({
                      type: 'move',
                      key: drag,
                      before: e.clientX < box.left + box.width / 2 ? k : (tabs[tabs.indexOf(k) + 1] ?? null),
                    })
                    setDrag('')
                  }}
                >
                  <button
                    className="plain"
                    aria-current={k === here ? 'page' : undefined}
                    title={[
                      t.project !== t.label ? t.project : null,
                      t.label,
                      engine && engineNames[engine],
                      status && statusLabel(status),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    onDoubleClick={() => {
                      const thread = t.page === 'thread' && state.threads.find((row) => row.id === t.id)
                      if (!t.tool && thread && thread.kind === 'project') edit({ kind: 'rename', thread })
                    }}
                    onClick={() => change({ type: 'open', key: k })}
                  >
                    {t.page === 'project' ? (
                      <ProjectMark project={state.projects.find((p) => p.id === t.id)!} />
                    ) : t.page === 'page' ? (
                      <AppIcon
                        icon={state.appIcons?.[t.id] ?? state.pages?.find((p) => p.id === t.id)?.app ?? t.id}
                      />
                    ) : engine ? (
                      <AgentMark engine={engine} />
                    ) : (
                      <Symbol />
                    )}
                    <span className="truncate">{t.label}</span>
                    {status && (
                      <span
                        className="tab-state"
                        role="img"
                        aria-label={statusLabel(status)}
                        title={statusLabel(status)}
                        data-status={status}
                      />
                    )}
                  </button>
                  <Icon label={t.label + ' 작업 탭 닫기'} onClick={() => change({ type: 'close', key: k })}>
                    <X />
                  </Icon>
                </div>
              )
            })}
          </div>
          {layout && (
            <>
              <Icon label="작업 탭 열기" aria-expanded={menu === 'open'} onClick={() => open('open')}>
                <Plus />
              </Icon>
              {actions &&
                createPortal(
                  <div className="ws-management">
                    <Icon
                      label="작업 영역 관리"
                      aria-expanded={menu === 'manage'}
                      onClick={() => open('manage')}
                    >
                      <Ellipsis />
                    </Icon>
                    {menu === 'manage' && (
                      <div className="ws-pop" role="dialog" aria-label="배치 옵션">
                        <button
                          className="plain"
                          disabled={!order}
                          onClick={() => change({ type: 'move', key: focus, before: tabs[order - 1] })}
                        >
                          탭 왼쪽으로 이동
                        </button>
                        <button
                          className="plain"
                          disabled={order === tabs.length - 1}
                          onClick={() =>
                            change({ type: 'move', key: focus, before: tabs[order + 2] ?? null })
                          }
                        >
                          탭 오른쪽으로 이동
                        </button>
                        <button
                          className="plain"
                          disabled={!other || width < 690}
                          onClick={() => separate('columns')}
                        >
                          <Columns2 />
                          좌우 분할
                        </button>
                        <button className="plain" disabled={!other} onClick={() => separate('rows')}>
                          <Rows2 />
                          상하 분할
                        </button>
                        {split && (
                          <button className="plain" onClick={() => change({ type: 'join' })}>
                            분할 해제
                          </button>
                        )}
                        {split && (
                          <button className="plain" onClick={() => change({ type: 'swap' })}>
                            <ArrowLeftRight />
                            위치 교환
                          </button>
                        )}
                        <button className="plain" onClick={() => change({ type: 'reset' })}>
                          이 프로젝트에서 현재 탭만 남기기
                        </button>
                      </div>
                    )}
                  </div>,
                  actions,
                )}
              {menu === 'open' && (
                <div
                  className="ws-pop ws-create"
                  role="dialog"
                  aria-label="작업 탭 선택"
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing || !['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key))
                      return
                    const list = Array.from(
                      e.currentTarget.querySelectorAll<HTMLElement>('input,button.plain:not(:disabled)'),
                    )
                    const index = list.indexOf(e.target as HTMLElement)
                    if (index < 0) return
                    if (e.key === 'Enter') {
                      if (index === 0) {
                        e.preventDefault()
                        list[1]?.click()
                      }
                      return
                    }
                    e.preventDefault()
                    list[(index + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus()
                  }}
                >
                  <label className="ws-filter">
                    <Search />
                    <input
                      type="search"
                      autoFocus
                      value={query}
                      placeholder="에이전트, 도구, 탭 검색"
                      aria-label="작업 탭 검색"
                      onChange={(e) => search(e.target.value)}
                    />
                  </label>
                  {project && (
                    <TabChoices
                      project={project}
                      conversation={conversation}
                      query={query}
                      close={() => show(undefined)}
                    />
                  )}
                  <div className="ws-section ws-existing">탭 전환</div>
                  {[...available.values()]
                    .filter(
                      (t) =>
                        (!t.tool || tabs.includes(address(t))) &&
                        t.label.toLowerCase().includes(query.trim().toLowerCase()),
                    )
                    .map((t) => {
                      const k = address(t),
                        Symbol = symbols[t.tool ?? t.page]
                      const thread =
                        t.page === 'thread' &&
                        (!t.tool || t.tool === 'terminal') &&
                        state.threads.find((row) => row.id === t.id && row.kind !== 'room')
                      return (
                        <div className="ws-pick" key={k}>
                          <button className="plain" onClick={() => change({ type: 'open', key: k })}>
                            {thread ? <AgentMark engine={forThread(state, thread).engine} /> : <Symbol />}
                            <span className="truncate">{t.label}</span>
                          </button>
                          {k !== focus && (
                            <Icon
                              label={t.label + ' 옆에 열기'}
                              onClick={() => change({ type: 'split', axis, key: k })}
                            >
                              {stacked ? <Rows2 /> : <Columns2 />}
                            </Icon>
                          )}
                        </div>
                      )
                    })}
                  <span className="ws-no-results" role="status">
                    검색 결과가 없습니다.
                  </span>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </>
  )
}

export function ProjectWorkspace() {
  const { here, available, layout, change, width, measure } = useContext(WorkspaceContext)!
  const container = useRef<HTMLDivElement>(null)
  const grid = useRef<HTMLDivElement>(null)
  const valid = !!layout
  // Retain connected tools during tab switches. Never start hidden sockets on restore.
  const [retained, keep] = useState<string[]>([])
  const visibleTools = layout?.visible.filter((k) => available.get(k)?.tool) ?? []
  const mounted = [...new Set([...retained.filter((k) => layout?.tabs.includes(k)), ...visibleTools])]
  useLayoutEffect(() => {
    keep(mounted)
  }, [JSON.stringify(mounted)])
  useLayoutEffect(() => {
    const node = container.current
    if (!node) return
    const observe = new ResizeObserver(() => measure(node.clientWidth))
    observe.observe(node)
    measure(node.clientWidth)
    return () => observe.disconnect()
  }, [valid])

  if (!layout) return <Body />
  const { visible, ratio, axis } = layout
  const split = visible.length === 2
  const stacked = axis === 'rows' || width < 690
  return (
    <div className="ws" ref={container}>
      <div
        className={'ws-grid' + (split ? ' divided' : '')}
        ref={grid}
        style={
          split
            ? {
                [stacked ? 'gridTemplateRows' : 'gridTemplateColumns']:
                  `minmax(0,${ratio}fr) 6px minmax(0,${100 - ratio}fr)`,
              }
            : undefined
        }
      >
        {[...visible, ...mounted.filter((k) => !visible.includes(k))].flatMap((k, i) => [
          split && i === 1 && (
            <div
              className="ws-handle"
              key="handle"
              role="separator"
              aria-label="작업 영역 크기"
              aria-valuenow={ratio}
              aria-valuemin={25}
              aria-valuemax={75}
              aria-orientation={stacked ? 'horizontal' : 'vertical'}
              tabIndex={0}
              onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
              onPointerMove={(e) => {
                if (!e.currentTarget.hasPointerCapture(e.pointerId) || !grid.current) return
                const box = grid.current.getBoundingClientRect()
                change({
                  type: 'resize',
                  ratio:
                    100 * (stacked ? (e.clientY - box.top) / box.height : (e.clientX - box.left) / box.width),
                })
              }}
              onDoubleClick={() => change({ type: 'resize', ratio: 50 })}
              onKeyDown={(e) => {
                if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) return
                e.preventDefault()
                change({
                  type: 'resize',
                  ratio: ratio + (['ArrowRight', 'ArrowDown'].includes(e.key) ? 5 : -5),
                })
              }}
            />
          ),
          <Surface
            key={k}
            target={available.get(k)!}
            hidden={!visible.includes(k)}
            active={here === k}
            activate={() => {
              if (here !== k) change({ type: 'open', key: k })
            }}
          />,
        ])}
      </div>
    </div>
  )
}
