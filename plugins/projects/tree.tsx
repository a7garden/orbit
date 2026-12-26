import { createContext, useContext, useEffect, useState, type DragEvent, type ReactNode } from 'react'
import { Minus, ChevronsDownUp, FolderPlus, House, Layers3, Rows2, Plus } from 'lucide-react'
import type { Group, Project } from '../../shared/model.ts'
import { Icon, useOrbit, type Page } from '../../web/ui.tsx'
import { homeLabel } from '../../web/builtin-labels.ts'
import { text as statusLabel } from '../../web/locale.ts'
import { preference } from '../../web/device.tsx'
import { useDevice } from '../../web/preferences.ts'
import { AppIcon } from '../studio/icons.tsx'
import { ProjectMark } from '../../web/marks.tsx'
import { windowTargets, projectResume } from '../../shared/layout.ts'
import { Pane } from '../../web/pane.tsx'
import { elapsed, type Row, type SectionProps } from '../../web/rail.tsx'

const ProjectSessions = createContext<{ sessions: Map<string, Row[]>; now: number }>({
  sessions: new Map(),
  now: 0,
})
const ProjectDrag = createContext<{
  source: Project | null
  start: (project: Project | null) => void
  over: string | null | undefined
  hover: (group: string | null | undefined) => void
} | null>(null)

const projectType = 'application/x-orbit-project'

function useProjectDrop(group: string | null, reveal?: () => void) {
  const { source, start, over, hover } = useContext(ProjectDrag)!
  const { execute, busy } = useOrbit()
  if (!source || source.group_id === group || busy) return {}
  return {
    'data-project-drop': over === group,
    onDragOver(e: DragEvent) {
      if (!e.dataTransfer.types.includes(projectType)) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'move'
      hover(group)
    },
    onDragLeave(e: DragEvent) {
      if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return
      if (over === group) hover(undefined)
    },
    async onDrop(e: DragEvent) {
      if (e.dataTransfer.getData(projectType) !== source.id) return
      e.preventDefault()
      start(null)
      hover(undefined)
      if (await execute({ type: 'project.move', id: source.id, group })) reveal?.()
    },
  }
}

function NavItem({
  label,
  icon,
  page: target,
  id,
  children,
}: {
  label: string
  icon: ReactNode
  page: Page
  id?: string
  children?: ReactNode
}) {
  const { state, page, current, go } = useOrbit()
  const drag = useContext(ProjectDrag)
  const movable =
    target === 'project' && id !== state.homeProject && drag
      ? state.projects.find((p) => p.id === id)
      : undefined
  const activePage = target === page && id === current
  return (
    <button
      className="nav"
      draggable={movable ? true : undefined}
      onDragStart={
        movable && drag
          ? (e) => {
              e.dataTransfer.effectAllowed = 'move'
              e.dataTransfer.setData(projectType, movable.id)
              drag.start(movable)
            }
          : undefined
      }
      onDragEnd={
        movable && drag
          ? () => {
              drag.start(null)
              drag.hover(undefined)
            }
          : undefined
      }
      aria-current={activePage ? 'page' : undefined}
      onClick={() => {
        if (target === 'project' && id) {
          const targets = windowTargets(state)
          if (targets.get(page + '/' + current)?.project !== id) {
            const read = (key: string) => {
              try {
                return JSON.parse(preference(key) ?? 'null')
              } catch {
                return null
              }
            }
            const dest = projectResume(
              id,
              targets,
              read('tabs:1:' + state.mode),
              read('workspace:1:' + state.mode + ':' + id),
            )
            if (dest) return go(dest.page, dest.id, dest.tool)
          }
        }
        go(target, id)
      }}
      title={label}
    >
      {icon}
      <span className="truncate">{label}</span>
      {children}
    </button>
  )
}

function useExpansion(key: string) {
  const [expanded, set] = useState(() => preference(key) !== 'closed')
  useEffect(() => {
    const sync = () => set(preference(key) !== 'closed')
    window.addEventListener('orbit-tree', sync)
    return () => window.removeEventListener('orbit-tree', sync)
  }, [key])
  return [expanded, set] as const
}
function ProjectBranch({ project: p }: { project: Project }) {
  const { state, edit, page, current } = useOrbit()
  const pages = useDevice().hidden['projectPages']
    ? []
    : (state.pages?.filter((item) => item.project === p.id) ?? [])
  const { sessions, now } = useContext(ProjectSessions)
  const chats = sessions.get(p.id) ?? []
  const count = pages.length + chats.length
  const [expanded, set] = useExpansion('project:' + p.id)
  useEffect(() => {
    if (
      (page === 'page' && pages.some((t) => t.id === current)) ||
      (page === 'thread' && chats.some((r) => r.t.id === current))
    )
      set(true)
  }, [page, current])
  return (
    <div className="proj-tree">
      <div className="tree-head" data-project={p.id}>
        {count > 0 ? (
          <Icon
            label={p.id + (expanded ? ' 접기' : ' 펼치기')}
            aria-expanded={expanded}
            onClick={() => {
              preference('project:' + p.id, expanded ? 'closed' : 'open')
              set(!expanded)
            }}
          >
            {expanded ? <Minus /> : <Plus />}
          </Icon>
        ) : (
          <span className="tree-spacer" aria-hidden />
        )}
        <NavItem
          page="project"
          id={p.id}
          label={homeLabel(p.id, state.homeProject)}
          icon={p.id === state.homeProject && !p.icon ? <House /> : <ProjectMark project={p} />}
        >
          {!expanded && count > 0 && <span className="tree-count">{count}</span>}
        </NavItem>
        <Icon label={p.id + ' 새 대화'} onClick={() => edit({ kind: 'session', project: p.id })}>
          <Plus />
        </Icon>
      </div>
      {expanded && count > 0 && (
        <div className="branch-chats">
          {chats.map(({ t, last, signal }) => (
            <NavItem key={t.id} page="thread" id={t.id} label={t.name} icon={<Rows2 />}>
              {signal ? (
                <span
                  className="project-signal"
                  role="img"
                  aria-label={statusLabel(signal)}
                  title={statusLabel(signal)}
                  data-signal={signal}
                />
              ) : (
                last && (
                  <time title={new Date(last.created).toLocaleString('ko-KR')}>
                    {elapsed(last.created, now)}
                  </time>
                )
              )}
            </NavItem>
          ))}
          {pages.map((item) => (
            <NavItem
              key={item.id}
              page="page"
              id={item.id}
              label={item.name}
              icon={<AppIcon icon={state.appIcons?.[item.id] ?? item.app} />}
            />
          ))}
        </div>
      )}
    </div>
  )
}
function GroupBranch({ group: g }: { group: Group }) {
  const { state, page, current } = useOrbit()
  const hasChildren =
    state.groups.some((s) => s.parent === g.id) || state.projects.some((p) => p.group_id === g.id)
  const [expanded, set] = useExpansion('group:' + g.id)
  const drop = useProjectDrop(g.id, () => {
    preference('group:' + g.id, 'open')
    set(true)
  })
  useEffect(() => {
    const project =
      page === 'project'
        ? current
        : page === 'thread'
          ? state.threads.find((t) => t.id === current && t.kind === 'project')?.project
          : page === 'page'
            ? state.pages?.find((p) => p.id === current)?.project
            : null
    let group = page === 'group' ? current : state.projects.find((p) => p.id === project)?.group_id
    const seen = new Set<string>()
    while (group && !seen.has(group)) {
      if (group === g.id) {
        set(true)
        break
      }
      seen.add(group)
      group = state.groups.find((item) => item.id === group)?.parent
    }
  }, [page, current, g.id])
  return (
    <div className="branch">
      <div className="tree-head group-head" {...drop}>
        {hasChildren ? (
          <Icon
            label={g.id + (expanded ? ' 접기' : ' 펼치기')}
            aria-expanded={expanded}
            onClick={() => {
              preference('group:' + g.id, expanded ? 'closed' : 'open')
              set(!expanded)
            }}
          >
            {expanded ? <Minus /> : <Plus />}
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
  const { hidden } = useDevice()
  const { state } = useOrbit()
  const home = !parent && state.projects.find((p) => p.id === state.homeProject)
  return (
    <>
      {home && !hidden['project:' + home.id] && <ProjectBranch project={home} />}
      {state.groups
        .filter((g) => g.parent === parent)
        .map((g) => (
          <GroupBranch key={g.id} group={g} />
        ))}
      {state.projects
        .filter((p) => p.id !== state.homeProject && p.group_id === parent && !hidden['project:' + p.id])
        .map((p) => (
          <ProjectBranch key={p.id} project={p} />
        ))}
    </>
  )
}

function UngroupTarget() {
  const drop = useProjectDrop(null)
  return (
    <div className="project-ungroup" {...drop}>
      그룹 밖으로 이동
    </div>
  )
}

export function Projects({ title, all, now }: SectionProps) {
  const [source, start] = useState<Project | null>(null)
  const [over, hover] = useState<string | null>()
  const sessions = new Map<string, Row[]>()
  for (const row of all) {
    if (row.t.kind !== 'project' || !row.t.project) continue
    const children = sessions.get(row.t.project) ?? []
    children.push(row)
    sessions.set(row.t.project, children)
  }
  const { state, edit } = useOrbit()
  function collapse() {
    for (const p of state.projects) preference('project:' + p.id, 'closed')
    for (const g of state.groups) preference('group:' + g.id, 'closed')
    window.dispatchEvent(new Event('orbit-tree'))
  }
  const { hidden } = useDevice()
  const visibleCount = state.projects.filter((p) => !hidden['project:' + p.id]).length
  return (
    <Pane
      compact
      id="projects"
      title={title}
      count={visibleCount}
      buttons={
        <>
          <Icon label="프로젝트 모두 접기" onClick={collapse}>
            <ChevronsDownUp />
          </Icon>
          <Icon label="그룹 추가" onClick={() => edit({ kind: 'group' })}>
            <FolderPlus />
          </Icon>
          <Icon label="프로젝트 추가" onClick={() => edit({ kind: 'project' })}>
            <Plus />
          </Icon>
        </>
      }
    >
      <ProjectSessions.Provider value={{ sessions, now }}>
        <ProjectDrag.Provider value={{ source, start, over, hover }}>
          <Folders />
          {source?.group_id && <UngroupTarget />}
        </ProjectDrag.Provider>
      </ProjectSessions.Provider>
      {!state.projects.length && !state.groups.length && (
        <button className="nav understated" onClick={() => edit({ kind: 'project' })}>
          <FolderPlus />
          폴더 연결
        </button>
      )}
    </Pane>
  )
}
