import { askConfirm } from '../../web/confirm.ts'
import { Team } from '../bots/team.tsx'
import { useEffect, useRef, useState } from 'react'
import {
  ChevronRight,
  ChevronLeft,
  Clock3,
  File,
  Folder,
  FolderOpen,
  History,
  Info,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings2,
} from 'lucide-react'
import { railState, tabStatuses } from '../../shared/sidebar.ts'
import { WorkStatus } from '../../web/work-status.tsx'
import { type Project, type FileListView, layers, repeatLabel } from '../../shared/model.ts'
import { roleOf, Avatar, Icon, Time, useOrbit } from '../../web/ui.tsx'
import { RoomInfo } from '../../web/rooms.tsx'
import { ProjectMark } from '../../web/marks.tsx'
import { ThreadTools } from '../threads/chat.tsx'
import { CopyText } from '../../web/reply.tsx'
import { Phase } from '../activity/operations.tsx'
import { ContextSummary } from './summary.tsx'
import { TurnReview } from '../threads/review.tsx'
import { fileReference, fileType, insertReference } from '../threads/references.ts'
import { takeChanges, takeFile } from '../../web/links.tsx'
import { GitCompare } from 'lucide-react'
import { Changes } from './changes.tsx'
import type { WebFacet, Target } from '../../web/host.ts'

import { members, trail } from '../projects/groups.ts'
function GroupDetails({ id }: { id: string }) {
  const { state, go } = useOrbit()
  const path = trail(state.groups, id)
  const projects = members(state, id)
  const names = new Set(projects.map((p) => p.id))
  const threads = state.threads.filter((t) => t.project && names.has(t.project) && !t.archived)
  const latest = new Map((state.latest ?? state.runs).map((r) => [r.thread, r.created]))
  const recent = threads
    .filter((t) => latest.has(t.id))
    .sort((a, b) => latest.get(b.id)! - latest.get(a.id)!)
    .slice(0, 5)
  return (
    <div className="detail-pane group-details">
      <section>
        <h3>그룹 경로</h3>
        {path.map((g, i) => (
          <button
            key={g.id}
            className="plain"
            disabled={g.id === id}
            style={{ paddingLeft: 8 + i * 10 }}
            onClick={() => go('group', g.id)}
          >
            <Folder size={15} />
            {g.id}
          </button>
        ))}
        <p className="hint">
          프로젝트 {projects.length} · 대화와 봇 {threads.length}
        </p>
      </section>
      {recent.length > 0 && (
        <section>
          <h3>최근 대화</h3>
          {recent.map((t) => (
            <button className="plain" key={t.id} onClick={() => go('thread', t.id)}>
              <span className="truncate">{t.name}</span>
              <small>{t.project}</small>
            </button>
          ))}
        </section>
      )}
      <section>
        <h3>공유 지침</h3>
        {path.some((g) => g.instructions) ? (
          path
            .filter((g) => g.instructions)
            .map((g) => (
              <div key={g.id}>
                <strong>{g.id}</strong>
                <p className="copy">{g.instructions}</p>
              </div>
            ))
        ) : (
          <p className="hint">적용된 그룹 지침이 없습니다.</p>
        )}
      </section>
    </div>
  )
}
function Details({ thread, project, onOpenFiles }: Target & { onOpenFiles?: () => void }) {
  const { state, edit, go, busy, execute, page, current } = useOrbit()
  if (page === 'group' && current) return <GroupDetails id={current} />
  const jobs = state.automations.filter((a) => a.thread === thread?.id && !a.archived)
  const rules = layers(state, project)
  const peers = project
    ? state.threads.filter((t) => t.project === project.id && !t.archived && t.id !== thread?.id)
    : []
  const status = thread && tabStatuses(state).get(thread.id)
  return (
    <div className="detail-pane">
      {thread && (
        <section className="detail-hero">
          <div className="detail-title">
            <Avatar thread={thread} />
            <div>
              <b>{thread.name}</b>
              <small className="detail-status">
                {roleOf(thread)} ·{' '}
                {thread.archived ? (
                  '보관됨'
                ) : thread.paused ? (
                  <WorkStatus status={railState.paused} />
                ) : status ? (
                  <WorkStatus status={status} />
                ) : (
                  '유휴 상태'
                )}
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
            {thread.kind === 'project' && !thread.archived && (
              <button
                className="plain"
                disabled={busy}
                onClick={async () => {
                  if (
                    (await askConfirm(
                      '이 대화를 보관할까요? 기록은 설정의 보관함에서 복원할 수 있습니다.',
                    )) &&
                    (await execute({ type: 'session.archive', id: thread.id, archived: true }))
                  )
                    go('settings', 'archived')
                }}
              >
                보관
              </button>
            )}
            {thread.kind === 'staff' && !thread.archived && (
              <button className="plain" onClick={() => edit({ kind: 'automation', thread: thread.id })}>
                <Clock3 />
                자동화
              </button>
            )}
          </div>
        </section>
      )}
      {project && <ContextSummary thread={thread} project={project} />}
      {thread?.main === 1 && <Team />}
      {thread?.kind === 'room' && <RoomInfo room={thread} />}
      <section>
        <h3>
          <span>작업 범위</span>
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
                ? '대화 전용 폴더'
                : '봇 전용 폴더'}
          </p>
        )}
      </section>
      {thread?.kind === 'staff' && !thread.archived && jobs.length > 0 && (
        <section>
          <h3>
            <span>
              자동화 <span className="count-pill">{jobs.length}</span>
            </span>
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
            <span>
              같은 프로젝트 대화 {peers.length > 0 && <span className="count-pill">{peers.length}</span>}
            </span>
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
          <span>적용 지침 {rules.length > 0 && <span className="count-pill">{rules.length}</span>}</span>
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
  const { state, edit, earlier, page, current } = useOrbit()
  const scope = page === 'group' && current ? new Set(members(state, current).map((p) => p.id)) : null
  const ids = new Set(
    state.threads
      .filter((t) =>
        thread ? t.id === thread.id : scope ? !!t.project && scope.has(t.project) : t.project === project?.id,
      )
      .map((t) => t.id),
  )
  const runs = state.runs.filter((r) => ids.has(r.thread)).reverse()
  return (
    <div className="detail-pane activity">
      <div className="panel-subbar">
        <span>최근 작업</span>
        {runs.length > 0 && <span className="count-pill">{runs.length}</span>}
      </div>
      {runs.map((r) => (
        <button
          className="plain activity-card"
          data-turn={r.id}
          key={r.id}
          onClick={() => edit({ kind: 'run', id: r.id })}
        >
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
          <p>이곳에서 시작한 작업 내역이 표시됩니다.</p>
        </div>
      )}
      {state.earlier && (
        <button className="activity-more" onClick={earlier}>
          이전 기록 더 보기
        </button>
      )}
    </div>
  )
}

function Files({ project, thread }: Target & { project: Project }) {
  const { state } = useOrbit()
  const [review, setReview] = useState('')
  const reviewed =
    location.hostname === '127.0.0.1' &&
    thread &&
    state.reviews?.includes(review) &&
    state.runs.some((r) => r.thread === thread.id && r.id === review)
  const [showChanges, toggleChanges] = useState(false)
  const [path, set] = useState<string[]>([])
  const [list, load] = useState<FileListView>()
  const [rev, reload] = useState(0)
  const [error, fail] = useState(false)
  const [filter, setFilter] = useState('')
  const [showFilter, setShowFilter] = useState(false)
  const [wanted, selectFile] = useState('')
  const filterRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const open = () => {
      const change = takeChanges(project.id)
      if (change) {
        setReview(change === 'git' ? '' : change)
        toggleChanges(change === 'git')
        return
      }
      const file = takeFile(project.id)
      if (file) {
        setReview('')
        toggleChanges(false)
        set(file.slice(0, -1))
        selectFile(file.at(-1) ?? '')
      }
    }
    open()
    window.addEventListener('orbit-file', open)
    return () => window.removeEventListener('orbit-file', open)
  }, [project.id])

  useEffect(() => {
    const abort = new AbortController()
    load(undefined)
    fail(false)
    if (wanted) {
      setFilter(wanted)
      setShowFilter(true)
    } else {
      setFilter('')
    }
    selectFile('')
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
  if (reviewed)
    return (
      <div className="folder-panel">
        <header className="folder-toolbar">
          <Icon label="파일 목록으로 돌아가기" onClick={() => setReview('')}>
            <ChevronLeft />
          </Icon>
          <b>변경 비교</b>
        </header>
        <div className="folder-entries review-panel">
          <small>{state.runs.find((r) => r.id === review)?.prompt.slice(0, 100)}</small>
          <TurnReview key={review} id={review} panel thread={thread.id} />
        </div>
      </div>
    )
  if (showChanges)
    return (
      <div className="folder-panel">
        <header className="folder-toolbar">
          <Icon label="파일 목록으로 돌아가기" onClick={() => toggleChanges(false)}>
            <ChevronLeft />
          </Icon>
          <b className="truncate">Git 변경사항</b>
          <Icon label="변경사항 새로고침" onClick={() => reload((n) => n + 1)}>
            <RefreshCw />
          </Icon>
        </header>
        <div className="folder-entries">
          <Changes
            project={project.id}
            revision={rev}
            open={(relative) => {
              const segments = relative.split('/')
              selectFile(segments.pop()!)
              set(segments)
              toggleChanges(false)
            }}
          />
        </div>
      </div>
    )
  const filterVisible = showFilter || !!filter || (list?.entries.length ?? 0) > 12

  return (
    <div className="folder-panel">
      <header className="folder-toolbar">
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
        {(state.tools?.localShell || state.tools?.canEnableShell) && (
          <Icon label="Git 변경사항" onClick={() => toggleChanges(true)}>
            <GitCompare />
          </Icon>
        )}
        <Icon
          label="파일 필터"
          aria-pressed={showFilter || !!filter}
          onClick={() => {
            const next = !showFilter
            setShowFilter(next)
            if (!next) setFilter('')
            else requestAnimationFrame(() => filterRef.current?.focus())
          }}
        >
          <Search />
        </Icon>
        <Icon label="폴더 새로고침" onClick={() => reload((v) => v + 1)}>
          <RefreshCw />
        </Icon>
      </header>
      {list && filterVisible && (
        <div className="folder-search">
          <Search aria-hidden />
          <input
            ref={filterRef}
            type="search"
            aria-label="파일 이름 필터"
            placeholder="현재 폴더에서 필터…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setFilter('')
                setShowFilter(false)
              }
            }}
          />
        </div>
      )}
      <div className="folder-entries">
        {entries?.map((item) =>
          item.folder ? (
            <button
              type="button"
              className="plain file-entry is-folder"
              data-relative={[...path, item.name].join('/')}
              key={item.name}
              onClick={() => set([...path, item.name])}
            >
              <Folder />
              <span className="truncate">{item.name}</span>
              <ChevronRight className="folder-chevron" />
            </button>
          ) : (
            <div
              className="file-entry is-file"
              draggable
              onDragStart={(e) => {
                const relative = [...path, item.name].join('/')
                e.dataTransfer.effectAllowed = 'copy'
                e.dataTransfer.setData(fileType, JSON.stringify({ project: project.id, path: relative }))
                e.dataTransfer.setData('text/plain', relative)
              }}
              data-relative={[...path, item.name].join('/')}
              key={item.name}
            >
              <File />
              <span title={item.name} className="truncate">
                {item.name}
              </span>
              <span className="file-copy">
                {thread && !thread.archived && !thread.paused && thread.kind !== 'room' && (
                  <Icon
                    label="대화에 경로 추가"
                    onClick={() =>
                      insertReference(thread.id, fileReference([...path, item.name].join('/')) + ' ')
                    }
                  >
                    <span aria-hidden>@</span>
                  </Icon>
                )}
                <CopyText text={[...path, item.name].join('/')} label="상대 경로 복사" />
              </span>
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
            <p>폴더를 불러오는 중…</p>
          </div>
        ) : !entries?.length ? (
          <div className="panel-empty">
            <FolderOpen />
            <p>{q ? '일치하는 파일이 없습니다.' : '표시할 파일이 없습니다.'}</p>
          </div>
        ) : (
          list.truncated && <p className="folder-note">처음 500개 항목만 표시합니다.</p>
        )}
      </div>
      <footer className="folder-footer">
        <span>{list ? `${entries?.length ?? 0}개 항목` : '탐색기'}</span>
        <span>숨김·링크 제외</span>
      </footer>
    </div>
  )
}

export default {
  panel: {
    info: {
      icon: Info,
      render: ({ thread, project, select }) => (
        <Details
          thread={thread}
          project={project}
          onOpenFiles={project ? () => select('files') : undefined}
        />
      ),
    },
    history: { icon: History, render: (props) => <Activity {...props} /> },
    files: {
      icon: FolderOpen,
      render: ({ project, thread }) =>
        project && <Files key={project.id} project={project} thread={thread} />,
    },
  },
} satisfies WebFacet
