import { ProjectPages, ProjectTools } from './pages.tsx'
import { AgentPreferences } from './pi-controls.tsx'
import { TerminalPreferences } from './terminal-settings.tsx'
import { ProjectMark } from './marks.tsx'
import { Access, Appearance, Environment, Remote } from './device.tsx'
import { useState } from 'react'
import { ChevronRight, Folder, Layers3, MessagesSquare, Pencil, Plus, SlidersHorizontal } from 'lucide-react'
import { active, layers, type Group, type Layer, type Project } from '../shared/model.ts'
import { CopyText } from './reply.tsx'
import { Avatar, Icon, Time, useOrbit } from './ui.tsx'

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
    <p className="hint">상속한 지침이 없습니다.</p>
  )
}

export function ProjectPage({ project: p }: { project: Project }) {
  const { state, edit, go } = useOrbit()
  const sessions = state.threads.filter((t) => t.project === p.id && !t.archived)
  const [query, search] = useState('')
  const latest = new Map(state.runs.map((r) => [r.thread, r]))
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
        <Icon label="프로젝트 설정" onClick={() => edit({ kind: 'project', project: p })}>
          <SlidersHorizontal />
        </Icon>
      </header>
      <ProjectPages project={p} />
      <section>
        <div className="subhead">
          <h2>
            대화 <small>{sessions.length}</small>
          </h2>
          <div className="actions">
            <button onClick={() => edit({ kind: 'staff', project: p.id })}>봇 추가</button>
            <button className="primary" onClick={() => edit({ kind: 'session', project: p.id })}>
              <Plus />새 대화
            </button>
          </div>
        </div>
        {sessions.length > 3 && (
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
          <p className="hint">
            {query ? '일치하는 대화가 없습니다.' : '새 대화나 이 폴더에서 작업할 봇을 추가하세요.'}
          </p>
        )}
      </section>
      <section>
        <div className="subhead">
          <div>
            <h2>적용 지침</h2>
            <small>적용 순서 · AGENTS.md 별도</small>
          </div>
          <button className="plain" onClick={() => edit({ kind: 'project', project: p })}>
            <SlidersHorizontal />
            지침 설정
          </button>
        </div>
        <Layers items={layers(state, p)} />
      </section>
      <ProjectTools project={p} />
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

export function Settings() {
  const { state, edit, execute, busy, current, go } = useOrbit()
  const [value, set] = useState(state.global)
  const [saved, mark] = useState(false)
  const tabs = [
    ['', '일반'],
    ['agent', 'Pi와 대화'],
    ['terminal', '터미널'],
    ['access', 'Mac 권한'],
    ['rules', '지침과 규칙'],
    ['archived', '보관함'],
  ]
  const tab = tabs.find(([key]) => key === current)?.[1] ?? '일반'
  const archived = state.threads.some((t) => t.archived === 1)
  return (
    <article className="page preferences">
      <header className="heading">
        <h1>설정</h1>
        <button className="plain" onClick={() => go('setup')}>
          시작 안내 보기
          <ChevronRight />
        </button>
      </header>
      <div className="pref-tabs" role="group" aria-label="설정 항목">
        {tabs
          .filter(([key]) => key !== 'archived' || archived || current === 'archived')
          .map(([key, item]) => (
            <button key={item} aria-pressed={item === tab} onClick={() => go('settings', key)}>
              {item}
            </button>
          ))}
      </div>
      {tab === '일반' && (
        <>
          <section>
            <Appearance />
          </section>
          <section>
            <h2>실행 환경</h2>
            {state.release && (
              <small>
                orbit {state.release.version} · {state.release.revision.slice(0, 8)}
              </small>
            )}
            <Environment />
          </section>
          <Remote />
          <section>
            <h2>키보드 단축키</h2>
            <div className="shortcuts-grid">
              {(
                [
                  ['빠른 이동', '⌘K'],
                  ['우측 패널 전환', '⌘J'],
                  ['설정 열기', '⌘,'],
                  ['대화 명령어', '/'],
                ] as const
              ).map(([label, key]) => (
                <div className="shortcut-item" key={key}>
                  <span>{label}</span>
                  <kbd>{key}</kbd>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
      {tab === 'Pi와 대화' && <AgentPreferences />}
      {tab === '터미널' && <TerminalPreferences />}
      {tab === 'Mac 권한' && (
        <section>
          <h2>Mac 앱 제어</h2>
          <p className="hint">
            {state.tools?.cua ? 'Cua Driver ' + state.tools.cua + ' · ' : ''}봇에게 Mac 앱 조작을 맡길 때만
            필요합니다. 앱을 지정한 요청은 실행 전에 따로 승인합니다.
          </p>
          <Access />
        </section>
      )}
      {tab === '보관함' && (
        <section>
          <h2>보관한 봇과 단체방</h2>
          {state.threads
            .filter((t) => t.archived)
            .map((t) => (
              <div key={t.id} className="subhead">
                <button
                  className="plain"
                  onClick={() => (t.kind === 'room' ? go('thread', t.id) : edit({ kind: 'staff', staff: t }))}
                >
                  <Avatar thread={t} />
                  {t.name}
                  {t.kind === 'room' ? ' · 단체방' : ''}
                </button>
                <button
                  disabled={busy}
                  onClick={() =>
                    void execute(
                      t.kind === 'room'
                        ? { type: 'room.archive', id: t.id, revision: t.roomRevision!, archived: false }
                        : { type: 'staff.archive', id: t.id, archived: false },
                    )
                  }
                >
                  복원
                </button>
              </div>
            ))}
          <small>
            {archived ? '복원해도 자동화는 일시 정지 상태로 남습니다.' : '보관한 봇과 단체방이 없습니다.'}
          </small>
        </section>
      )}
      <section hidden={tab !== '지침과 규칙'}>
        <h2>전체 지침</h2>
        <label>
          <small>모든 봇과 프로젝트의 새 요청에 적용합니다. 도구 권한을 부여하지는 않습니다.</small>
          <textarea
            rows={5}
            maxLength={12000}
            aria-label="전체 지침"
            value={value}
            onChange={(e) => {
              set(e.target.value)
              mark(false)
            }}
          />
        </label>
        <div className="actions">
          {saved && <small role="status">저장했습니다.</small>}
          <button
            className="primary"
            disabled={busy || state.global === value.trim()}
            onClick={async () => {
              if (await execute({ type: 'global.save', instructions: value })) mark(true)
            }}
          >
            저장
          </button>
        </div>
      </section>
      <section hidden={tab !== '지침과 규칙'}>
        <div className="subhead">
          <h2>공유 규칙</h2>
          <button onClick={() => edit({ kind: 'pack' })}>
            <Plus />
            규칙 추가
          </button>
        </div>
        <p className="hint">서로 다른 그룹에서도 프로젝트 설정에서 같은 규칙을 선택할 수 있습니다.</p>
        {state.packs.length ? (
          state.packs.map((pack) => (
            <button className="link-row" key={pack.id} onClick={() => edit({ kind: 'pack', pack: pack.id })}>
              <span>{pack.id}</span>
              <Pencil />
            </button>
          ))
        ) : (
          <div className="inline-empty">
            <p>등록된 공유 규칙이 없습니다.</p>
            <button className="primary" onClick={() => edit({ kind: 'pack' })}>
              <Plus />첫 공유 규칙 만들기
            </button>
          </div>
        )}
      </section>
    </article>
  )
}
