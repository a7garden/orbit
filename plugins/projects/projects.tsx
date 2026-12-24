import './home.css'
import { ProjectAgents } from './agents.tsx'
import { ProjectActivity } from './events.tsx'
import { ProjectPages, ProjectTools } from '../work-pages/pages.tsx'
import { PackagePreview } from '../records/preview.tsx'
import { ProjectMark } from '../../web/marks.tsx'
import { Fragment, useEffect, useState, type ReactNode } from 'react'
import {
  ChevronRight,
  Folder,
  FolderPlus,
  Layers3,
  MessagesSquare,
  Pencil,
  Plus,
  Settings2,
  UserPlus,
} from 'lucide-react'
import { active, layers, type Group, type Layer, type Project } from '../../shared/model.ts'
import { CopyText } from '../../web/reply.tsx'
import { Avatar, Icon, Time, useOrbit, Dialog } from '../../web/ui.tsx'
import { trail } from './groups.ts'

function Layers({ items }: { items: Layer[] }) {
  return items.length ? (
    <div className="layers">
      {items.map((layer, i) => (
        <section key={i}>
          <h3>
            <span className="layer-step">{String(i + 1).padStart(2, '0')}</span>
            {layer.label}
          </h3>
          <p className="copy">{layer.instructions || '작성된 지침 없음'}</p>
        </section>
      ))}
    </div>
  ) : (
    <p className="hint">적용할 지침이 없습니다.</p>
  )
}

function Path({ parent }: { parent: string | null }) {
  const { state, go } = useOrbit()
  const parts = trail(state.groups, parent)
  if (!parts.length) return null
  return (
    <nav className="home-path" aria-label="상위 그룹">
      {parts.map((g) => (
        <span key={g.id}>
          <button className="plain" onClick={() => go('group', g.id)}>
            {g.id}
          </button>
          <ChevronRight size={13} />
        </span>
      ))}
    </nav>
  )
}
export function ProjectSettings({ id }: { id: string }) {
  const { state, edit } = useOrbit()
  const p = state.projects.find((p) => p.id === id)
  const [tab, set] = useState('일반')
  if (!p) return null
  return (
    <Dialog title="프로젝트 설정">
      <div className="project-settings">
        <nav aria-label="프로젝트 설정 메뉴">
          {['일반', '권한', '에이전트', '활동', '앱 관리'].map((name) => (
            <button key={name} aria-pressed={tab === name} className="plain" onClick={() => set(name)}>
              {name}
            </button>
          ))}
        </nav>
        {tab === '일반' && (
          <>
            <section>
              <div className="settings-name">
                <ProjectMark project={p} />
                <strong>{p.id}</strong>
                <button onClick={() => edit({ kind: 'project', project: p })}>
                  <Pencil size={14} />
                  정보와 지침 편집
                </button>
              </div>
              <div className="settings-path">
                <span>{p.folder}</span>
                <CopyText label="프로젝트 경로 복사" text={p.folder} />
              </div>
              <Path parent={p.group_id} />
            </section>
            <section>
              <h2>적용 지침</h2>
              <Layers items={layers(state, p).filter((l) => l.instructions)} />
            </section>
          </>
        )}
        {tab === '권한' && <ProjectTools project={p} />}
        {tab === '에이전트' && <ProjectAgents project={p.id} />}
        {tab === '활동' && <ProjectActivity project={p.id} />}
        {tab === '앱 관리' && <PackagePreview settings project={id} />}
      </div>
    </Dialog>
  )
}
type Repo = { branch: string | null; changed: number; stale: number } | null
// The folder is shared by every conversation of the project, so its state stays in view.
function RepoState({ project: p }: { project: Project }) {
  const { state, execute, busy } = useOrbit()
  const [repo, set] = useState<Repo | undefined>()
  const threads = state.threads.filter((t) => t.project === p.id && !t.archived)
  const running = threads.filter((t) => state.runs.some((r) => r.thread === t.id && active(r.phase))).length
  const phases = state.runs.map((r) => r.id + r.phase).join()
  const read = () =>
    fetch('/api/project-git?' + new URLSearchParams({ id: p.id }), { headers: { 'X-Orbit-Client': '1' } })
      .then((r) => (r.ok ? r.json() : null))
      .then(set)
      .catch(() => {})
  useEffect(() => {
    void read()
  }, [p.id, p.folder, phases])
  if (repo === undefined) return null
  const items: ReactNode[] = []
  if (repo?.branch) items.push(<b key="branch">{repo.branch}</b>)
  if (repo) items.push(<span key="changed">변경 {repo.changed}</span>)
  items.push(<span key="running">실행 중 대화 {running}</span>)
  if (repo && repo.stale > 0)
    items.push(
      <span key="stale">사라진 워크트리 {repo.stale}</span>,
      <button
        key="prune"
        className="plain"
        disabled={busy}
        onClick={async () => {
          if (await execute({ type: 'project.prune', id: p.id })) await read()
        }}
      >
        기록 치우기
      </button>,
    )
  return (
    <p className="repo-state">
      {items.map((item, i) => (
        <Fragment key={i}>
          {i > 0 && <i>·</i>}
          {item}
        </Fragment>
      ))}
    </p>
  )
}
export function ProjectPage({ project: p }: { project: Project }) {
  const { state, edit, go } = useOrbit()
  const sessions = state.threads.filter((t) => t.project === p.id && !t.archived)
  const [query, search] = useState('')
  const latest = new Map((state.latest ?? state.runs).map((r) => [r.thread, r]))
  const shown = sessions
    .filter((t) => t.name.toLowerCase().includes(query.toLowerCase().trim()))
    .sort((a, b) => (latest.get(b.id)?.created ?? 0) - (latest.get(a.id)?.created ?? 0))
  return (
    <article className="page project-page">
      <Path parent={p.group_id} />
      <header className="home-title">
        <button
          className="plain home-mark"
          aria-label="프로젝트 아이콘 편집"
          onClick={() => edit({ kind: 'project', project: p })}
        >
          <ProjectMark project={p} />
        </button>
        <h1>{p.id}</h1>
        <Icon label="프로젝트 설정" onClick={() => edit({ kind: 'projectSettings', project: p.id })}>
          <Settings2 />
        </Icon>
      </header>
      <RepoState project={p} />
      <ProjectPages project={p} />
      <section className="home-sessions">
        <div className="subhead">
          <h2>대화와 봇</h2>
          <div className="actions">
            <button className="plain" onClick={() => edit({ kind: 'staff', project: p.id })}>
              <UserPlus />봇 추가
            </button>
            <button className="plain" onClick={() => edit({ kind: 'session', project: p.id })}>
              <Plus />새 대화
            </button>
          </div>
        </div>
        {(sessions.length > 3 || query) && (
          <input
            type="search"
            aria-label="대화 찾기"
            placeholder="대화 이름 검색"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        )}
        {shown.length ? (
          shown.map((t) => {
            const run = latest.get(t.id)
            const isRunning = state.runs.some((r) => r.thread === t.id && active(r.phase))
            const isWaiting = state.runs.some((r) => r.thread === t.id && r.phase === 'approval')
            return (
              <div className="project-chat" key={t.id}>
                <button className="link-row" onClick={() => go('thread', t.id)}>
                  {t.kind === 'staff' ? <Avatar thread={t} /> : <MessagesSquare />}
                  <span className="row-text">
                    <span className="row-title">
                      <b className="truncate">{t.name}</b>
                      <span className="kind-tag">{t.kind === 'staff' ? '봇' : '세션'}</span>
                      {isRunning && <span className="pulse" aria-label="실행 중" />}
                      {!isRunning && isWaiting && <span className="dot-approval" aria-label="승인 대기" />}
                    </span>
                    <small>
                      {t.paused ? '일시 정지 · ' : ''}
                      {run?.title || run?.prompt || t.role || '새 대화'}
                    </small>
                  </span>
                  {run && <Time at={run.created} />}
                </button>
                <Icon
                  label={t.name + (t.kind === 'staff' ? ' 봇 설정' : ' 이름 변경')}
                  onClick={() =>
                    edit(t.kind === 'staff' ? { kind: 'staff', staff: t } : { kind: 'rename', thread: t })
                  }
                >
                  <Pencil />
                </Icon>
              </div>
            )
          })
        ) : (
          <p className="hint">{query ? '일치하는 대화가 없습니다.' : '아직 대화가 없습니다.'}</p>
        )}
      </section>
    </article>
  )
}
export function GroupPage({ group: g }: { group: Group }) {
  const { state, go, edit } = useOrbit()
  const groups = state.groups.filter((x) => x.parent === g.id)
  const projects = state.projects.filter((p) => p.group_id === g.id)
  return (
    <article className="page project-page group-home">
      <Path parent={g.parent} />
      <header className="home-title">
        <span className="group-emblem">
          <Layers3 />
        </span>
        <h1>{g.id}</h1>
        <Icon label="그룹 설정" onClick={() => edit({ kind: 'group', group: g })}>
          <Settings2 />
        </Icon>
      </header>
      <section>
        <div className="subhead">
          <h2>그룹과 프로젝트</h2>
          <div className="actions">
            <button className="plain" onClick={() => edit({ kind: 'group', parent: g.id })}>
              <FolderPlus />
              그룹 추가
            </button>
            <button className="plain" onClick={() => edit({ kind: 'project', parent: g.id })}>
              <Plus />
              프로젝트 추가
            </button>
          </div>
        </div>
        {groups.map((child) => {
          const count =
            state.groups.filter((x) => x.parent === child.id).length +
            state.projects.filter((p) => p.group_id === child.id).length
          return (
            <button key={child.id} className="plain home-row" onClick={() => go('group', child.id)}>
              <Folder />
              <b>{child.id}</b>
              <small>항목 {count}</small>
              <ChevronRight />
            </button>
          )
        })}
        {projects.map((p) => {
          const count = state.threads.filter((t) => t.project === p.id && !t.archived).length
          return (
            <button key={p.id} className="plain home-row" onClick={() => go('project', p.id)}>
              <ProjectMark project={p} />
              <b>{p.id}</b>
              <small>대화 {count}</small>
              <ChevronRight />
            </button>
          )
        })}
        {!projects.length && !groups.length && (
          <p className="hint">이 그룹에 프로젝트나 하위 그룹을 추가하세요.</p>
        )}
      </section>
    </article>
  )
}
