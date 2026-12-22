import { Team } from './threads.tsx'
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  ChevronRight,
  ChevronLeft,
  Clock3,
  File,
  Folder,
  FolderOpen,
  Globe,
  History,
  Info,
  Maximize2,
  Minimize2,
  PanelLeft,
  PanelRight,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  SquareTerminal,
  X,
} from 'lucide-react'
import { type Thread, type Project, type FileListView, layers, active, repeatLabel } from '../shared/model.ts'
import { roleOf, Avatar, Icon, Time, useOrbit } from './ui.tsx'
import { RoomInfo } from './rooms.tsx'
import { ProjectMark } from './marks.tsx'
import { Browser } from './browser.tsx'
import { ThreadTools } from './chat.tsx'
import { CopyText } from './reply.tsx'
import { Phase } from './operations.tsx'
import { preference, mac } from './device.tsx'
const Console = lazy(() => import('./console.tsx'))

type Tab = { page: 'thread' | 'project'; id: string }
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
  const inTask = !!current && (page === 'thread' || page === 'project')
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
      {!inTask && <b className="window-label truncate">{label}</b>}
      {!inTask && tabs.length > 0 && <span className="topbar-sep" aria-hidden />}
      {(inTask || tabs.length > 0) && (
        <>
          <div className="work-tabs" ref={strip}>
            {tabs.map((tab, i) => {
              const thread = tab.page === 'thread' ? state.threads.find((t) => t.id === tab.id) : undefined
              const project = tab.page === 'project' ? state.projects.find((p) => p.id === tab.id) : undefined
              if (!thread && !project) return null
              const name = thread?.name ?? tab.id
              const running = thread && state.runs.some((r) => r.thread === thread.id && active(r.phase))
              return (
                <div className={'work-tab' + (i === selected ? ' selected' : '')} key={tab.page + tab.id}>
                  <button
                    className="plain"
                    aria-current={i === selected ? 'page' : undefined}
                    onClick={() => go(tab.page, tab.id)}
                    title={name}
                  >
                    {thread ? <Avatar thread={thread} /> : project && <ProjectMark project={project} />}
                    <span className="truncate">{name}</span>
                    {running && <span className="pulse" aria-label="실행 중" />}
                  </button>
                  <Icon label={name + ' 탭 닫기'} onClick={() => close(i)}>
                    <X />
                  </Icon>
                </div>
              )
            })}
          </div>
          {inTask && (
            <div className="single-title truncate">
              {state.threads.find((t) => t.id === current)?.name || label}
            </div>
          )}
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

type Target = { thread?: Thread; project?: Project }
function Details({ thread, project, onOpenFiles }: Target & { onOpenFiles?: () => void }) {
  const { state, edit, go } = useOrbit()
  const jobs = state.automations.filter((a) => a.thread === thread?.id)
  const rules = layers(state, project)
  const peers = project
    ? state.threads.filter((t) => t.project === project.id && !t.archived && t.id !== thread?.id)
    : []
  const isRunning = thread ? state.runs.some((r) => r.thread === thread.id && active(r.phase)) : false
  const isWaiting = thread ? state.runs.some((r) => r.thread === thread.id && r.phase === 'approval') : false
  return (
    <div className="detail-pane">
      {thread && (
        <section className="detail-hero">
          <div className="detail-title">
            <Avatar thread={thread} />
            <div>
              <b>{thread.name}</b>
              <small className="detail-status">
                <span
                  className={
                    'status-dot ' +
                    (thread.archived
                      ? 'offline'
                      : thread.paused
                        ? 'preview'
                        : isRunning
                          ? 'running'
                          : isWaiting
                            ? 'preview'
                            : 'live')
                  }
                  aria-hidden
                />
                {roleOf(thread)} ·{' '}
                {thread.archived
                  ? '보관됨'
                  : thread.paused
                    ? '일시 정지'
                    : isRunning
                      ? '작업 중'
                      : isWaiting
                        ? '승인 대기'
                        : '대기 중'}
              </small>
            </div>
            {thread.kind === 'room' ? (
              !thread.archived && (
                <Icon label="참여 봇 관리" onClick={() => edit({ kind: 'room', room: thread })}>
                  <Settings2 />
                </Icon>
              )
            ) : thread.kind === 'project' ? (
              <Icon label="대화 이름 변경" onClick={() => edit({ kind: 'rename', thread })}>
                <Pencil />
              </Icon>
            ) : (
              <Icon label="봇 설정" onClick={() => edit({ kind: 'staff', staff: thread })}>
                <Settings2 />
              </Icon>
            )}
          </div>
          {thread.role && <p className="copy">{thread.role}</p>}
          <div className="detail-tools">
            <ThreadTools thread={thread} />
            {thread.kind === 'staff' && !thread.archived && (
              <button className="plain" onClick={() => edit({ kind: 'automation', thread: thread.id })}>
                <Clock3 />
                자동화
              </button>
            )}
          </div>
        </section>
      )}
      {thread?.main === 1 && <Team />}
      {thread?.kind === 'room' && <RoomInfo room={thread} />}
      <section>
        <h3>
          작업 범위
          {project && onOpenFiles && (
            <button className="plain inline-link" onClick={onOpenFiles}>
              파일 보기
              <ChevronRight />
            </button>
          )}
        </h3>
        {project ? (
          <>
            <button className="detail-row plain" onClick={() => go('project', project.id)}>
              <ProjectMark project={project} />
              <b className="truncate">{project.id}</b>
              <ChevronRight />
            </button>
            <div className="location">
              <span>{project.folder}</span>
              <CopyText text={project.folder} label="폴더 경로 복사" />
            </div>
          </>
        ) : (
          <p className="scope-note">
            <Folder />
            {thread?.kind === 'room'
              ? '단체방 전용 폴더'
              : thread?.kind === 'project'
                ? '세션 전용 폴더'
                : '봇 전용 폴더'}
          </p>
        )}
      </section>
      {thread?.kind === 'staff' && !thread.archived && jobs.length > 0 && (
        <section>
          <h3>
            자동화 <span className="count-pill">{jobs.length}</span>
            <Icon label="자동화 추가" onClick={() => edit({ kind: 'automation', thread: thread.id })}>
              <Plus />
            </Icon>
          </h3>
          {jobs.map((a) => (
            <button
              key={a.id}
              className="plain detail-row"
              onClick={() => edit({ kind: 'automation', automation: a })}
            >
              <Clock3 />
              <span className="truncate">{a.name}</span>
              <small>{a.paused ? '정지' : repeatLabel(a.schedule)}</small>
            </button>
          ))}
        </section>
      )}
      {project && (
        <section>
          <h3>
            같은 프로젝트 대화 {peers.length > 0 && <span className="count-pill">{peers.length}</span>}
            <Icon label="새 프로젝트 대화" onClick={() => edit({ kind: 'session', project: project.id })}>
              <Plus />
            </Icon>
          </h3>
          {peers.map((t) => (
            <button key={t.id} className="plain detail-row" onClick={() => go('thread', t.id)}>
              <Avatar thread={t} />
              <span className="truncate">{t.name}</span>
            </button>
          ))}
          {!peers.length && (
            <button
              className="plain detail-row subtle-cta"
              onClick={() => edit({ kind: 'session', project: project.id })}
            >
              <Plus />새 대화 시작
            </button>
          )}
        </section>
      )}
      <section>
        <h3>
          적용 지침 {rules.length > 0 && <span className="count-pill">{rules.length}</span>}
          <Icon
            label="지침 설정"
            onClick={() => (project ? edit({ kind: 'project', project }) : go('settings', 'rules'))}
          >
            <Settings2 />
          </Icon>
        </h3>
        {rules.length ? (
          rules.map((layer, i) => (
            <details className="rule-accordion" key={i}>
              <summary>
                <ChevronRight />
                <span className="truncate">{layer.label}</span>
              </summary>
              <p className="copy">{layer.instructions || '작성된 지침 없음'}</p>
            </details>
          ))
        ) : (
          <button
            className="plain detail-row subtle-cta"
            onClick={() => (project ? edit({ kind: 'project', project }) : go('settings', 'rules'))}
          >
            <Plus />
            지침 추가
          </button>
        )}
      </section>
    </div>
  )
}
function Activity({ thread, project }: Target) {
  const { state, edit, earlier } = useOrbit()
  const ids = new Set(
    state.threads.filter((t) => (thread ? t.id === thread.id : t.project === project?.id)).map((t) => t.id),
  )
  const runs = state.runs.filter((r) => ids.has(r.thread)).reverse()
  return (
    <div className="detail-pane activity">
      {runs.map((r) => (
        <button className="plain" key={r.id} onClick={() => edit({ kind: 'run', id: r.id })}>
          <span>
            <Phase run={r} />
            <Time at={r.created} />
          </span>
          <b>{r.title || r.prompt}</b>
        </button>
      ))}
      {!runs.length && (
        <div className="panel-empty">
          <History />
          <p>이곳에서 시작한 작업을 표시합니다.</p>
        </div>
      )}
      {state.earlier && <button onClick={earlier}>이전 기록 더 보기</button>}
    </div>
  )
}
function Files({ project }: { project: Project }) {
  const [path, set] = useState<string[]>([])
  const [list, load] = useState<FileListView>()
  const [rev, reload] = useState(0)
  const [error, fail] = useState(false)
  const [filter, setFilter] = useState('')
  useEffect(() => {
    const abort = new AbortController()
    load(undefined)
    fail(false)
    setFilter('')
    const query = new URLSearchParams({ id: project.id, path: path.join('/') })
    void fetch('/api/folder?' + query, { headers: { 'X-Orbit-Client': '1' }, signal: abort.signal })
      .then(async (r) => {
        if (!r.ok) throw Error()
        const data = await r.json()
        if (!abort.signal.aborted) load(data)
      })
      .catch(() => {
        if (!abort.signal.aborted) fail(true)
      })
    return () => abort.abort()
  }, [project.id, path, rev])
  const q = filter.trim().toLowerCase()
  const entries = q ? list?.entries.filter((e) => e.name.toLowerCase().includes(q)) : list?.entries
  return (
    <div className="folder-panel">
      <header>
        <Icon label="상위 폴더" disabled={!path.length} onClick={() => set(path.slice(0, -1))}>
          <ChevronLeft />
        </Icon>
        <nav className="breadcrumbs" aria-label="폴더 경로">
          <button
            type="button"
            className="plain crumb"
            aria-current={!path.length ? 'location' : undefined}
            onClick={() => set([])}
          >
            {project.id}
          </button>
          {path.map((segment, i) => (
            <span className="crumb-part" key={segment + i}>
              <ChevronRight aria-hidden />
              <button
                type="button"
                className="plain crumb"
                aria-current={i === path.length - 1 ? 'location' : undefined}
                onClick={() => set(path.slice(0, i + 1))}
              >
                {segment}
              </button>
            </span>
          ))}
        </nav>
        <Icon label="폴더 새로고침" onClick={() => reload((v) => v + 1)}>
          <RefreshCw />
        </Icon>
      </header>
      {list && list.entries.length > 8 && (
        <div className="folder-search">
          <Search aria-hidden />
          <input
            type="search"
            aria-label="파일 이름 필터"
            placeholder="파일 필터…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </div>
      )}
      <div>
        {entries?.map((item) =>
          item.folder ? (
            <button className="plain file-entry" key={item.name} onClick={() => set([...path, item.name])}>
              <Folder />
              <span className="truncate">{item.name}</span>
              <ChevronRight />
            </button>
          ) : (
            <div className="file-entry" key={item.name}>
              <File />
              <span title={item.name} className="truncate">
                {item.name}
              </span>
              <CopyText text={[...path, item.name].join('/')} label="상대 경로 복사" />
            </div>
          ),
        )}
        {error ? (
          <div className="panel-empty">
            <FolderOpen />
            <p>폴더를 열 수 없습니다.</p>
          </div>
        ) : !list ? (
          <div className="panel-empty">
            <p>불러오는 중…</p>
          </div>
        ) : !entries?.length ? (
          <div className="panel-empty">
            <FolderOpen />
            <p>{q ? '일치하는 파일이 없습니다.' : '표시할 파일이 없습니다.'}</p>
          </div>
        ) : (
          list.truncated && <p className="folder-note">처음 500개만 표시합니다.</p>
        )}
      </div>
      <small>숨김·링크 제외 · 상대 경로 복사</small>
    </div>
  )
}

const tools = [
  ['info', '정보', Info],
  ['files', '파일', FolderOpen],
  ['history', '작업 기록', History],
  ['browser', '브라우저', Globe],
  ['terminal', '터미널', SquareTerminal],
] as const
type Tool = (typeof tools)[number][0]
export function Workbench({
  thread,
  project,
  controls,
  children,
}: Target & { controls: HTMLDivElement | null; children: ReactNode }) {
  const { sheet } = useOrbit()
  const enabled = !!(thread || project)
  const home: Tool = thread ? 'info' : 'files'
  const [panel, setPanel] = useState<Tool | null>(() =>
    !enabled || innerWidth < 1100 || preference('panel') === 'off' ? null : home,
  )
  const [wide, expand] = useState(false)
  const [browser, keep] = useState(false)
  const frame = useRef<HTMLDivElement>(null)
  const [width, size] = useState(() => Number(preference('width')) || 314)
  const [toolWidth, sizeTool] = useState(() => Number(preference('toolWidth')) || 500)
  const isTool = panel === 'terminal' || panel === 'browser'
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
  const available = tools.filter(([id]) =>
    id === 'files' ? !!project : id === 'terminal' || id === 'browser' ? !!thread && !thread.archived : true,
  )
  function select(tab: Tool | null) {
    if (tab === 'browser') keep(true)
    if (!tab) expand(false)
    setPanel(tab)
    if (innerWidth >= 1100) preference('panel', tab ? 'on' : 'off')
  }
  useEffect(() => {
    if (!enabled || sheet) return
    function key(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault()
        select(panel ? null : home)
      }
      if (e.key === 'Escape' && panel && innerWidth <= 760 && !(e.target instanceof HTMLInputElement))
        select(null)
    }
    function open(e: Event) {
      const id = (e as CustomEvent).detail
      if ((id === 'browser' || id === 'terminal') && thread && !thread.archived) select(id)
    }
    window.addEventListener('orbit-panel', open)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('orbit-panel', open)
    }
  }, [enabled, sheet, panel, home, thread?.archived])
  function resize(next: number) {
    const px = Math.round(Math.max(285, Math.min(next, room - 365)))
    if (isTool) sizeTool(px)
    else size(px)
    preference(isTool ? 'toolWidth' : 'width', String(px))
  }
  const dockWidth = Math.max(285, Math.min(room - 365, isTool ? toolWidth : width))
  return (
    <div className={'stage' + (panel ? ' showing' : '') + (wide ? ' expanded' : '')} ref={frame}>
      {controls &&
        enabled &&
        createPortal(
          <>
            {thread && !thread.archived && (
              <>
                <Icon
                  label={browser ? '브라우저 (세션 유지 중)' : '브라우저'}
                  aria-pressed={panel === 'browser'}
                  className={'icon' + (browser && panel !== 'browser' ? ' retained' : '')}
                  onClick={() => select(panel === 'browser' ? null : 'browser')}
                >
                  <Globe />
                </Icon>
                <Icon
                  label="터미널"
                  aria-pressed={panel === 'terminal'}
                  onClick={() => select(panel === 'terminal' ? null : 'terminal')}
                >
                  <SquareTerminal />
                </Icon>
              </>
            )}
            <Icon
              label={panel ? '우측 패널 닫기 (⌘J)' : '우측 패널 열기 (⌘J)'}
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
              {available.map(([id, label, Symbol]) => {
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
                      (id === 'browser' && browser && !activeTab ? ' retained' : '')
                    }
                    onClick={() => select(id)}
                  >
                    <Symbol />
                    {activeTab && <span>{label}</span>}
                  </button>
                )
              })}
            </div>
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
          <div className="dock-body" key={panel ?? 'none'} hidden={panel === 'browser'}>
            {panel === 'info' && (
              <Details
                thread={thread}
                project={project}
                onOpenFiles={project ? () => select('files') : undefined}
              />
            )}
            {panel === 'history' && <Activity thread={thread} project={project} />}
            {panel === 'files' && project && <Files project={project} />}
            {panel === 'terminal' && thread && (
              <Suspense fallback={null}>
                <Console id={thread.id} />
              </Suspense>
            )}
          </div>
          {browser && thread && (
            <div className="browser-holder" hidden={panel !== 'browser'}>
              <Browser
                manualOnly={thread.kind === 'room'}
                thread={thread.id}
                close={() => {
                  keep(false)
                  select(null)
                }}
              />
            </div>
          )}
        </section>
      )}
    </div>
  )
}
