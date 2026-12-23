import { createRoot } from 'react-dom/client'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ChevronRight,
  Clock3,
  MessageSquare,
  PanelsTopLeft,
  FolderPlus,
  Inbox,
  Layers3,
  MessagesSquare,
  Pause,
  Plus,
  Search,
  Settings,
  X,
} from 'lucide-react'
import { active, type Command, type Group, type View, type Project } from '../shared/model.ts'
import { Avatar, Context, ErrorNote, Icon, useOrbit, type Page, type Sheet } from './ui.tsx'
import { WorkPageView } from './pages.tsx'
import { Chat } from './chat.tsx'
import { UpdateNotice } from './update.tsx'
import { Workbench, WindowTabs } from './workbench.tsx'
import { ProjectMark } from './marks.tsx'
import { Operations, Automations } from './operations.tsx'
import { GroupPage, ProjectPage, Settings as Preferences } from './projects.tsx'
import { Forms } from './forms.tsx'
import { Setup } from './setup.tsx'
import { preference } from './device.tsx'
import './style.css'
import './setup.css'
import './bench.css'
import './orbit.css'
import './rooms.css'
import { UsersRound } from 'lucide-react'
import { Threads } from './threads.tsx'

const labels: Record<Page, string> = {
  threads: '스레드',
  inbox: '받은함',
  setup: '시작 안내',
  automation: '자동화',
  history: '작업 기록',
  settings: '설정',
  project: '프로젝트',
  page: '작업 페이지',
  group: '그룹',
  thread: '대화',
}

function route() {
  const [p, key] = location.hash.slice(1).split('/')
  try {
    if (Object.hasOwn(labels, p))
      return { page: p as Page, current: key ? decodeURIComponent(key) : undefined }
  } catch {
    /* malformed location: fall back to the inbox */
  }
  return { page: 'inbox' as Page, current: undefined }
}

function NavItem({
  label,
  icon,
  page: target,
  id,
  activeOverride,
  children,
}: {
  label: string
  icon: ReactNode
  page: Page
  id?: string
  activeOverride?: boolean
  children?: ReactNode
}) {
  const { page, current, go } = useOrbit()
  const activePage =
    activeOverride ?? (target === page && (target === 'settings' || target === 'history' || id === current))
  return (
    <button
      className="nav"
      aria-current={activePage ? 'page' : undefined}
      onClick={() => go(target, id)}
      title={label}
    >
      {icon}
      <span className="truncate">{label}</span>
      {children}
    </button>
  )
}

function ProjectBranch({ project: p }: { project: Project }) {
  const { state, edit, page, current } = useOrbit()
  const pages = state.pages?.filter((item) => item.project === p.id) ?? []
  const sessions = state.threads.filter((t) => t.project === p.id && t.kind === 'project' && !t.archived)
  const [expanded, set] = useState(() => preference('project:' + p.id) !== 'closed')
  useEffect(() => {
    if (
      (page === 'page' && pages.some((t) => t.id === current)) ||
      (page === 'thread' && sessions.some((t) => t.id === current))
    )
      set(true)
  }, [page, current])
  return (
    <div className="proj-tree">
      <div className="tree-head">
        {sessions.length + pages.length > 0 ? (
          <Icon
            label={p.id + (expanded ? ' 접기' : ' 펼치기')}
            aria-expanded={expanded}
            onClick={() => {
              preference('project:' + p.id, expanded ? 'closed' : 'open')
              set(!expanded)
            }}
          >
            <ChevronRight />
          </Icon>
        ) : (
          <span className="tree-spacer" aria-hidden />
        )}
        <NavItem page="project" id={p.id} label={p.id} icon={<ProjectMark project={p} />}>
          {!expanded && sessions.length > 0 && <span className="tree-count">{sessions.length}</span>}
        </NavItem>
        <Icon label={p.id + ' 새 대화'} onClick={() => edit({ kind: 'session', project: p.id })}>
          <Plus />
        </Icon>
      </div>
      {expanded && sessions.length + pages.length > 0 && (
        <div className="branch-chats">
          {pages.map((item) => (
            <NavItem key={item.id} page="page" id={item.id} label={item.name} icon={<PanelsTopLeft />} />
          ))}
          {sessions.map((t) => {
            const isRunning = state.runs.some((r) => r.thread === t.id && active(r.phase))
            const isWaiting = state.runs.some((r) => r.thread === t.id && r.phase === 'approval')
            return (
              <NavItem key={t.id} page="thread" id={t.id} label={t.name} icon={<MessageSquare />}>
                {t.paused ? (
                  <Pause aria-label="일시 정지" />
                ) : isRunning ? (
                  <span aria-label="실행 중" className="pulse" />
                ) : isWaiting ? (
                  <span aria-label="승인 대기" className="dot-approval" />
                ) : null}
              </NavItem>
            )
          })}
        </div>
      )}
    </div>
  )
}
function GroupBranch({ group: g }: { group: Group }) {
  const { state, page, current } = useOrbit()
  const hasChildren =
    state.groups.some((s) => s.parent === g.id) || state.projects.some((p) => p.group_id === g.id)
  const [expanded, set] = useState(() => preference('group:' + g.id) !== 'closed')
  useEffect(() => {
    if (page === 'group' && current === g.id) set(true)
  }, [page, current, g.id])
  return (
    <div className="branch">
      <div className="tree-head group-head">
        {hasChildren ? (
          <Icon
            label={g.id + (expanded ? ' 접기' : ' 펼치기')}
            aria-expanded={expanded}
            onClick={() => {
              preference('group:' + g.id, expanded ? 'closed' : 'open')
              set(!expanded)
            }}
          >
            <ChevronRight />
          </Icon>
        ) : (
          <span className="tree-spacer" aria-hidden />
        )}
        <NavItem page="group" id={g.id} label={g.id} icon={<Layers3 />} />
      </div>
      {expanded && hasChildren && (
        <div className="nested">
          <Folders parent={g.id} />
        </div>
      )}
    </div>
  )
}
function Folders({ parent = null }: { parent?: string | null }) {
  const { state } = useOrbit()
  return (
    <>
      {state.groups
        .filter((g) => g.parent === parent)
        .map((g) => (
          <GroupBranch key={g.id} group={g} />
        ))}
      {state.projects
        .filter((p) => p.group_id === parent)
        .map((p) => (
          <ProjectBranch key={p.id} project={p} />
        ))}
    </>
  )
}

function Sidebar({ close, connected }: { close: () => void; connected: boolean }) {
  const { state, edit, go, page } = useOrbit()
  const awaiting = state.runs.filter((r) => r.phase === 'approval').length
  const pendingOffers = state.runs.reduce(
    (sum, r) => sum + (r.offers?.filter((o) => o.status === 'pending').length ?? 0),
    0,
  )
  const needsYou = awaiting + pendingOffers
  const unread = state.runs.filter((r) => r.unread).length
  const activeRuns = state.runs.filter((r) => active(r.phase)).length
  const windows =
    state.mode === 'pi'
      ? state.quota?.windows.filter((w) => w.resetAt > Date.now()).sort((a, b) => a.minutes - b.minutes)
      : undefined
  const people = state.threads.filter((t) => t.kind === 'staff' && !t.archived)
  const rooms = state.threads.filter((t) => t.kind === 'room' && !t.archived)
  const modeDot = !connected
    ? 'offline'
    : state.mode === 'offline'
      ? 'offline'
      : state.mode === 'preview'
        ? 'preview'
        : 'live'
  return (
    <aside>
      <div className="brand">
        <img src="/axis.svg" alt="" />
        orbit
        <button
          type="button"
          className="plain search-trigger"
          aria-label="빠른 이동 (⌘K)"
          title="빠른 이동 (⌘K)"
          onClick={() => edit({ kind: 'switch' })}
        >
          <Search />
          <kbd>⌘K</kbd>
        </button>
        <button className="icon mobile-only" aria-label="메뉴 닫기" onClick={close}>
          <X />
        </button>
      </div>
      <nav aria-label="작업 공간">
        <NavItem
          label="받은함"
          icon={<Inbox />}
          page="inbox"
          activeOverride={page === 'inbox' || page === 'history'}
        >
          {needsYou > 0 ? (
            <span className="badge urgent" aria-label={'확인 필요 ' + needsYou + '건'}>
              {needsYou}
            </span>
          ) : unread > 0 ? (
            <span className="badge" aria-label={'읽지 않은 보고 ' + unread + '건'}>
              {unread}
            </span>
          ) : null}
        </NavItem>
        <NavItem label="스레드" icon={<MessagesSquare />} page="threads">
          {activeRuns > 0 && (
            <span className="badge live" aria-label={'실행 중 ' + activeRuns + '건'}>
              {activeRuns}
            </span>
          )}
        </NavItem>
        <NavItem label="자동화" icon={<Clock3 />} page="automation" />
        <div className="category">
          <span>봇</span>
          <Icon label="봇 추가" onClick={() => edit({ kind: 'staff' })}>
            <Plus />
          </Icon>
        </div>
        {people.map((t) => {
          const isRunning = state.runs.some((r) => r.thread === t.id && active(r.phase))
          const isWaiting = state.runs.some(
            (r) =>
              r.thread === t.id && (r.phase === 'approval' || r.offers?.some((o) => o.status === 'pending')),
          )
          return (
            <NavItem key={t.id} page="thread" id={t.id} label={t.name} icon={<Avatar thread={t} />}>
              {t.main === 1 && !isRunning && !isWaiting && <small className="main-tag">메인</small>}
              {t.paused ? (
                <Pause aria-label="일시 정지" />
              ) : isRunning ? (
                <span aria-label="실행 중" className="pulse" />
              ) : isWaiting ? (
                <span aria-label="확인 대기" className="dot-approval" />
              ) : null}
            </NavItem>
          )
        })}
        {!people.length && (
          <button className="nav understated" onClick={() => edit({ kind: 'staff' })}>
            <Plus />첫 봇 추가
          </button>
        )}
        {rooms.length ? (
          <>
            <div className="category">
              <span>단체방</span>
              <Icon label="새 단체방" onClick={() => edit({ kind: 'room' })}>
                <Plus />
              </Icon>
            </div>
            {rooms.map((t) => (
              <NavItem key={t.id} page="thread" id={t.id} label={t.name} icon={<Avatar thread={t} />}>
                {t.paused ? (
                  <Pause aria-label="일시 정지" />
                ) : state.runs.some((r) => r.thread === t.id && active(r.phase)) ? (
                  <span aria-label="답변 중" className="pulse" />
                ) : (
                  <small className="room-size">{t.members?.length}</small>
                )}
              </NavItem>
            ))}
          </>
        ) : (
          <button className="nav understated room-new" onClick={() => edit({ kind: 'room' })}>
            <UsersRound />새 단체방
          </button>
        )}
        <div className="category">
          <span>프로젝트</span>
          <Icon label="그룹 추가" onClick={() => edit({ kind: 'group' })}>
            <Layers3 />
          </Icon>
          <Icon label="프로젝트 추가" onClick={() => edit({ kind: 'project' })}>
            <Plus />
          </Icon>
        </div>
        <Folders />
        {!state.projects.length && !state.groups.length && (
          <button className="nav understated" onClick={() => edit({ kind: 'project' })}>
            <FolderPlus />
            폴더 연결
          </button>
        )}
      </nav>
      <div className="base">
        {!!windows?.length && (
          <button
            className="quota-brief plain"
            onClick={() => go('settings', 'agent')}
            title="ChatGPT 계정 한도 · 남은 비율"
          >
            <span>남은 한도</span>
            {windows.map((w, i) => (
              <b key={i}>
                {w.minutes % 1440 === 0
                  ? w.minutes / 1440 + '일'
                  : w.minutes % 60 === 0
                    ? w.minutes / 60 + '시간'
                    : w.minutes + '분'}{' '}
                {Number((100 - w.used).toFixed(1))}%
              </b>
            ))}
          </button>
        )}
        <NavItem label="설정" icon={<Settings />} page="settings" />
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
    </aside>
  )
}

function Body() {
  const { state, current, page, go } = useOrbit()
  const thread = state.threads.find((t) => t.id === current)
  const project = state.projects.find((p) => p.id === current)
  const group = state.groups.find((g) => g.id === current)
  switch (page) {
    case 'threads':
      return <Threads />
    case 'settings':
      return <Preferences />
    case 'automation':
      return <Automations />
    case 'inbox':
    case 'history':
      return <Operations history={page === 'history'} key={page} />
    case 'thread':
      if (thread) return <Chat thread={thread} key={thread.id} />
      break
    case 'group':
      if (group) return <GroupPage group={group} />
      break
    case 'page': {
      const item = state.pages?.find((p) => p.id === current)
      if (item) return <WorkPageView key={item.id} page={item} />
      break
    }
    case 'project':
      if (project) return <ProjectPage project={project} />
      break
  }
  return (
    <div className="empty">
      <h2>항목을 찾을 수 없습니다.</h2>
      <button onClick={() => go('inbox')}>받은함으로</button>
    </div>
  )
}

function App() {
  const [state, setState] = useState<View>()
  const [{ page, current }, navigate] = useState(route)
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [busy, setBusy] = useState(false)
  const [controls, setControls] = useState<HTMLDivElement | null>(null)
  const sending = useRef(false)
  const [error, warn] = useState('')
  const [connected, connect] = useState(true)
  const [compact, setCompact] = useState(matchMedia('(max-width: 760px)').matches)
  const [open, toggle] = useState(!compact)
  const sequence = useRef(0)
  const limit = useRef(100)
  const refresh = useCallback(async () => {
    const latest = ++sequence.current
    try {
      const { page, current } = route()
      const query = new URLSearchParams({ limit: String(limit.current) })
      if (page === 'thread' && current) query.set('thread', current)
      const response = await fetch('/api/state?' + query, { headers: { 'X-Orbit-Client': '1' } })
      if (!response.ok) throw Error()
      const data: View = await response.json()
      const main = data.threads.find((t) => t.main)
      if (sequence.current === latest) {
        if (
          !location.hash &&
          !preference('welcome') &&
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
          history.replaceState(null, '', '#thread/' + main.id)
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
    const events = new EventSource('/api/events')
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
      if (mq.matches) toggle(false)
      void refresh()
    }
    window.addEventListener('hashchange', changed)
    return () => {
      events.close()
      mq.removeEventListener('change', resize)
      window.removeEventListener('hashchange', changed)
    }
  }, [refresh])
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (route().page === 'setup') return
      if (e.metaKey && e.key === ',' && !sheet) {
        e.preventDefault()
        location.hash = 'settings'
        return
      }
      if (e.key === 'Escape' && compact && !sheet) toggle(false)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !sheet) {
        e.preventDefault()
        if (compact) toggle(false)
        setSheet({ kind: 'switch' })
      }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [compact, sheet])
  function edit(s: Sheet | null) {
    warn('')
    setSheet(s)
    if (compact) toggle(false)
  }
  function go(page: Page, id?: string) {
    edit(null)
    const next = page + (id ? '/' + encodeURIComponent(id) : '')
    if (route().page === 'setup') location.replace('#' + next)
    else location.hash = next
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
  return (
    <Context.Provider
      value={{
        state,
        page,
        sheet,
        current,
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
      {page === 'setup' ? (
        <Setup connected={connected} />
      ) : (
        <div className={'app' + (open ? ' open' : '')}>
          {open && <Sidebar close={() => toggle(false)} connected={connected} />}
          {open && compact && (
            <button aria-label="사이드바 닫기" className="veil" onClick={() => toggle(false)} />
          )}
          <main inert={open && compact}>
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
              key={page === 'settings' ? page : page + '-' + current}
              thread={thread}
              project={state.projects.find(
                (p) => p.id === (page === 'project' ? current : (workPage?.project ?? thread?.project)),
              )}
            >
              <Body />
            </Workbench>
          </main>
          {sheet && <Forms sheet={sheet} key={sheet.kind} />}
        </div>
      )}
    </Context.Provider>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
