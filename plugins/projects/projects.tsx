import './home.css'
import { ProjectAgents } from './agents.tsx'
import { ProjectActivity } from './events.tsx'
import { ProjectPages, ProjectTools } from '../work-pages/pages.tsx'
import { ProjectMark } from '../../web/marks.tsx'
import { useState } from 'react'
import {
  ArrowLeft,
  ChevronRight,
  Folder,
  Layers3,
  MessagesSquare,
  Pencil,
  Plus,
  Settings2,
  UserPlus,
} from 'lucide-react'
import { active, layers, type Group, type Layer, type Project } from '../../shared/model.ts'
import { CopyText } from '../../web/reply.tsx'
import { Avatar, Icon, Time, useOrbit } from '../../web/ui.tsx'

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

export function ProjectPage({ project: p }: { project: Project }) {
  const { state, edit, go } = useOrbit()
  const sessions = state.threads.filter((t) => t.project === p.id && !t.archived)
  const [query, search] = useState('')
  const [settings, configure] = useState(false)
  const latest = new Map((state.latest ?? state.runs).map((r) => [r.thread, r]))
  const shown = sessions
    .filter((t) => t.name.toLowerCase().includes(query.toLowerCase().trim()))
    .sort((a, b) => (latest.get(b.id)?.created ?? 0) - (latest.get(a.id)?.created ?? 0))
  return (
    <article className="page project-page">
      <header className="project-hero">
        <button
          className="plain project-emblem"
          aria-label="프로젝트 아이콘 편집"
          onClick={() => edit({ kind: 'project', project: p })}
        >
          <ProjectMark project={p} />
        </button>
        <div>
          {p.group_id && (
            <button className="plain parent-link" onClick={() => go('group', p.group_id!)}>
              {p.group_id}
              <ChevronRight />
            </button>
          )}
          <h1>{p.id}</h1>
          <div className="project-path-chip">
            <span className="truncate" title={p.folder}>
              {p.folder}
            </span>
            <CopyText label="프로젝트 경로 복사" text={p.folder} />
          </div>
        </div>
        <button
          className="plain project-configure"
          aria-label={settings ? '프로젝트 홈' : '프로젝트 설정'}
          onClick={() => configure(!settings)}
        >
          {settings ? (
            <>
              <ArrowLeft />
              프로젝트 홈
            </>
          ) : (
            <>
              <Settings2 />
              설정
            </>
          )}
        </button>
      </header>
      {settings ? (
        <div className="project-settings">
          <section>
            <div className="subhead">
              <h2>프로젝트 설정</h2>
              <button onClick={() => edit({ kind: 'project', project: p })}>
                <Pencil />
                정보와 지침 편집
              </button>
            </div>
            <p className="hint">
              이 프로젝트에만 적용할 지침을 작성하고 아이콘, 그룹과 공유 규칙을 변경합니다.
            </p>
          </section>
          <ProjectTools project={p} />
          <section>
            <h2>적용 지침</h2>
            <p className="hint">아래 순서로 적용합니다. 폴더의 AGENTS.md는 별도로 읽습니다.</p>
            <Layers items={layers(state, p).filter((item) => item.instructions)} />
          </section>
          <div className="project-advanced">
            <ProjectAgents project={p.id} />
            <ProjectActivity project={p.id} />
          </div>
        </div>
      ) : (
        <>
          <ProjectPages project={p} />
          <section>
            <div className="subhead">
              <h2>
                대화와 봇 <small>{sessions.length}</small>
              </h2>
              <div className="actions">
                <button className="plain" onClick={() => edit({ kind: 'staff', project: p.id })}>
                  <UserPlus />봇 추가
                </button>
                <button className="primary" onClick={() => edit({ kind: 'session', project: p.id })}>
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
                          {!isRunning && isWaiting && (
                            <span className="dot-approval" aria-label="승인 대기" />
                          )}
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
              <p className="hint">
                {query
                  ? '일치하는 대화가 없습니다.'
                  : '이 폴더에서 시작한 대화와 프로젝트에 배정한 봇이 여기에 표시됩니다.'}
              </p>
            )}
          </section>
        </>
      )}
    </article>
  )
}

export function GroupPage({ group: g }: { group: Group }) {
  const { state, edit, go } = useOrbit()
  const subGroups = state.groups.filter((s) => s.parent === g.id)
  const subProjects = state.projects.filter((p) => p.group_id === g.id)
  return (
    <article className="page">
      <header className="heading">
        <h1>{g.id}</h1>
        <button onClick={() => edit({ kind: 'group', group: g })}>
          <Pencil />
          그룹 설정
        </button>
      </header>
      <section>
        <h2>그룹 지침</h2>
        <p className="copy">{g.instructions || '등록한 지침이 없습니다.'}</p>
        <small>하위 그룹과 프로젝트의 다음 요청부터 적용됩니다.</small>
      </section>
      <section>
        <div className="subhead">
          <h2>프로젝트</h2>
          <div className="controls">
            <button onClick={() => edit({ kind: 'group', parent: g.id })}>
              <Plus />
              하위 그룹
            </button>
            <button className="primary" onClick={() => edit({ kind: 'project', parent: g.id })}>
              <Plus />
              폴더 연결
            </button>
          </div>
        </div>
        {subGroups.map((s) => (
          <button className="link-row" key={s.id} onClick={() => go('group', s.id)}>
            <Layers3 />
            <span>{s.id}</span>
            <ChevronRight />
          </button>
        ))}
        {subProjects.map((p) => (
          <button className="link-row" key={p.id} onClick={() => go('project', p.id)}>
            <ProjectMark project={p} />
            <span>{p.id}</span>
            <ChevronRight />
          </button>
        ))}
        {!subGroups.length && !subProjects.length && (
          <div className="inline-empty">
            <p>이 그룹에 연결된 프로젝트나 하위 그룹이 없습니다.</p>
            <div className="actions">
              <button onClick={() => edit({ kind: 'group', parent: g.id })}>
                <Plus />
                하위 그룹 추가
              </button>
              <button className="primary" onClick={() => edit({ kind: 'project', parent: g.id })}>
                <Folder />첫 폴더 연결
              </button>
            </div>
          </div>
        )}
      </section>
    </article>
  )
}
