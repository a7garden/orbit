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
  Settings2,
  SquareTerminal,
  X,
} from 'lucide-react'
import { type Thread, type Project, type FileListView, layers, active, repeatLabel } from '../shared/model.ts'
import { Avatar, Icon, Time, useOrbit } from './ui.tsx'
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
      {(inTask || tabs.length > 0) && (
        <>
          <div className="work-tabs" ref={strip}>
            {tabs.map((tab, i) => {
              const thread = tab.page === 'thread' ? state.threads.find((t) => t.id === tab.id) : undefined
              const project = tab.page === 'project' ? state.projects.find((p) => p.id === tab.id) : undefined
              if (!thread && !project) return null
              const name = thread?.name ?? tab.id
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
              label={project ? '프로젝트 대화 추가' : '봇 추가하기'}
              onClick={() => edit(project ? { kind: 'session', project } : { kind: 'staff' })}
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
function Details({ thread, project }: Target) {
  const { state, edit, go } = useOrbit()
  const jobs = state.automations.filter((a) => a.thread === thread?.id)
  const rules = layers(state, project)
  const peers = project
    ? state.threads.filter((t) => t.project === project.id && !t.archived && t.id !== thread?.id)
    : []
  return (
    <div className="detail-pane">
      {thread && (
        <section>
          <div className="detail-title">
            <Avatar thread={thread} />
            <div>
              <b>{thread.name}</b>
              <small>
                {thread.kind === 'staff' ? '봇' : '프로젝트 대화'} ·{' '}
                {thread.archived
                  ? '보관됨'
                  : thread.paused
                    ? '일시 정지'
                    : state.runs.some((r) => r.thread === thread.id && active(r.phase))
                      ? '작업 중'
                      : '대기 중'}
              </small>
            </div>
            {thread.kind === 'project' && (
              <Icon label="대화 이름 변경" onClick={() => edit({ kind: 'rename', thread })}>
                <Pencil />
              </Icon>
            )}
          </div>
          {thread.role && <p className="copy">{thread.role}</p>}
          <div className="detail-tools">
            <ThreadTools thread={thread} />
          </div>
        </section>
      )}
      <section>
        <h3>작업 위치</h3>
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
          <p>
            <Folder />봇 전용 폴더
          </p>
        )}
      </section>
      {thread?.kind === 'staff' && !thread.archived && (
        <section>
          <h3>
            자동화{' '}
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
          {!jobs.length && (
            <button
              className="plain detail-row"
              onClick={() => edit({ kind: 'automation', thread: thread.id })}
            >
              <Clock3 />
              정기 업무 만들기
            </button>
          )}
        </section>
      )}
      {project && (
        <section>
          <h3>
            같은 프로젝트의 대화{' '}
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
          {!peers.length && <small>연결된 다른 대화가 없습니다.</small>}
        </section>
      )}
      <section>
        <h3>
          적용 지침{' '}
          <Icon
            label="지침 설정"
            onClick={() => (project ? edit({ kind: 'project', project }) : go('settings', 'rules'))}
          >
            <Settings2 />
          </Icon>
        </h3>
        {rules.length ? (
          rules.map((layer, i) => (
            <details key={i}>
              <summary>{layer.label}</summary>
              <p className="copy">{layer.instructions || '작성된 지침 없음'}</p>
            </details>
          ))
        ) : (
          <small>추가 지침이 없습니다.</small>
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
      {!runs.length && <p>이곳에서 시작한 작업을 표시합니다.</p>}
      {state.earlier && <button onClick={earlier}>이전 기록 더 보기</button>}
    </div>
  )
}
function Files({ project }: { project: Project }) {
  const [path, set] = useState<string[]>([])
  const [list, load] = useState<FileListView>()
  const [rev, reload] = useState(0)
  const [error, fail] = useState(false)
  useEffect(() => {
    const abort = new AbortController()
    load(undefined)
    fail(false)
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
  return (
    <div className="folder-panel">
      <header>
        <Icon label="상위 폴더" disabled={!path.length} onClick={() => set(path.slice(0, -1))}>
          <ChevronLeft />
        </Icon>
        <b className="truncate" title={[project.id, ...path].join('/')}>
          {path.at(-1) ?? project.id}
        </b>
        <Icon label="폴더 새로고침" onClick={() => reload((v) => v + 1)}>
          <RefreshCw />
        </Icon>
      </header>
      <div>
        {list?.entries.map((item) =>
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
          <p>폴더를 열 수 없습니다.</p>
        ) : !list ? (
          <p>불러오는 중…</p>
        ) : !list.entries.length ? (
          <p>표시할 파일이 없습니다.</p>
        ) : (
          list.truncated && <p>처음 500개만 표시합니다.</p>
        )}
      </div>
      <small>숨김 항목과 링크는 제외합니다. 파일 옆에서 상대 경로를 복사할 수 있습니다.</small>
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
  const { sheet, edit } = useOrbit()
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
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [enabled, sheet, panel, home])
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
                  label={browser && panel !== 'browser' ? '브라우저 열기' : '브라우저'}
                  className={'icon' + (browser ? ' retained' : '')}
                  aria-pressed={panel === 'browser'}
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
            {thread?.kind === 'staff' && (
              <Icon label="봇 설정" onClick={() => edit({ kind: 'staff', staff: thread })}>
                <Settings2 />
              </Icon>
            )}
            <Icon
              label={panel ? '우측 패널 닫기' : '우측 패널 열기'}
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
            {available.map(([id, label, Symbol]) => (
              <Icon key={id} label={label + ' 패널'} aria-pressed={panel === id} onClick={() => select(id)}>
                <Symbol />
              </Icon>
            ))}
            <i />
            <Icon
              className="icon enlarge"
              label={wide ? '분할 보기' : '패널 확대'}
              onClick={() => expand(!wide)}
            >
              {wide ? <Minimize2 /> : <Maximize2 />}
            </Icon>
            <Icon label="패널 접기" onClick={() => select(null)}>
              <X />
            </Icon>
          </header>
          {panel === 'info' && <Details thread={thread} project={project} />}
          {panel === 'history' && <Activity thread={thread} project={project} />}
          {panel === 'files' && project && <Files project={project} />}
          {panel === 'terminal' && thread && (
            <Suspense fallback={null}>
              <Console id={thread.id} />
            </Suspense>
          )}
          {browser && thread && (
            <div className="browser-holder" hidden={panel !== 'browser'}>
              <Browser
                thread={thread.id}
                hide={() => select(null)}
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
