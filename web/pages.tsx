import { useEffect, useState, type ComponentType } from 'react'
import { ArrowLeft, PanelsTopLeft, Plus, Trash2 } from 'lucide-react'
import {
  codingTools,
  phaseLabels,
  type PageContent,
  type BoardItem,
  type AppView,
  type Project,
  type ProjectApp,
  type WorkPage,
  type Phase,
} from '../shared/model.ts'
import { Icon, useOrbit } from './ui.tsx'
import './pages.css'

function useData<T>(path: string, revision: unknown, updates?: unknown) {
  const [data, set] = useState<T>()
  const [failed, fail] = useState(false)
  const refresh = data && typeof data === 'object' && 'live' in data && data.live ? updates : undefined
  useEffect(() => {
    const ctrl = new AbortController()
    fail(false)
    void fetch('/api/' + path, { headers: { 'X-Orbit-Client': '1' }, signal: ctrl.signal })
      .then(async (res) => {
        if (!res.ok) throw Error()
        const value = await res.json()
        if (!ctrl.signal.aborted) set(value)
      })
      .catch(() => {
        if (!ctrl.signal.aborted) fail(true)
      })
    return () => ctrl.abort()
  }, [path, revision, refresh])
  return { data, failed }
}

export function ProjectPages({ project }: { project: Project }) {
  const { state, go } = useOrbit()
  const [creating, show] = useState(false)
  const pages = state.pages?.filter((p) => p.project === project.id) ?? []
  return (
    <section>
      <div className="subhead">
        <h2>
          작업 페이지 <small>{pages.length}</small>
        </h2>
        <button onClick={() => show(!creating)}>
          {creating ? (
            '취소'
          ) : (
            <>
              <Plus />새 페이지
            </>
          )}
        </button>
      </div>
      {creating && <CreatePage project={project.id} />}
      {pages.map((page) => (
        <button key={page.id} className="link-row" onClick={() => go('page', page.id)}>
          <PanelsTopLeft />
          <span className="truncate">{page.name}</span>
        </button>
      ))}
      {!pages.length && !creating && (
        <p className="hint">작업 보드나 변경 검토 페이지를 추가할 수 있습니다.</p>
      )}
    </section>
  )
}

function CreatePage({ project }: { project: string }) {
  const { execute, go, busy } = useOrbit()
  const { data, failed } = useData<ProjectApp[]>('apps?' + new URLSearchParams({ project }), project)
  const [kind, choose] = useState('boards/tasks')
  const [title, name] = useState('')
  const [app, action] = kind.split('/')
  const selected = data?.find((a) => a.id === app)?.actions.find((a) => a.id === action)
  if (!data || failed)
    return <p role="status">{failed ? '프로젝트 앱을 불러오지 못했습니다.' : '불러오는 중…'}</p>
  return (
    <form
      className="page-create"
      onSubmit={async (e) => {
        e.preventDefault()
        if (!selected) return
        const id = await execute({
          type: 'page.create',
          project,
          app,
          action,
          name: title.trim() || selected.name,
        })
        if (id) go('page', id)
      }}
    >
      <select aria-label="페이지 유형" value={kind} onChange={(e) => choose(e.target.value)}>
        {data.map((a) => (
          <optgroup key={a.id} label={a.name}>
            {a.actions.map((item) => (
              <option key={item.id} value={a.id + '/' + item.id}>
                {item.name}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <input
        aria-label="페이지 이름"
        placeholder={selected?.name}
        value={title}
        onChange={(e) => name(e.target.value)}
        maxLength={72}
      />
      <button className="primary" disabled={busy || !selected}>
        만들기
      </button>
    </form>
  )
}

export function ProjectTools({ project }: { project: Project }) {
  const { execute, busy } = useOrbit()
  const enabled = project.codingTools ?? codingTools
  return (
    <section>
      <h2>코딩 도구</h2>
      <div className="page-tools">
        {codingTools.map((tool) => (
          <label key={tool}>
            <input
              type="checkbox"
              checked={enabled.includes(tool)}
              disabled={busy}
              onChange={(e) => {
                const next = codingTools.filter((t) => (t === tool ? e.target.checked : enabled.includes(t)))
                void execute({ type: 'project.tools', project: project.id, enabled: next })
              }}
            />
            {tool}
          </label>
        ))}
      </div>
      <p className="hint">다음 Durable 요청부터 적용됩니다. bash로도 파일을 읽고 쓸 수 있습니다.</p>
      <h2>작업 페이지 권한</h2>
      <select
        className="page-access"
        aria-label="작업 페이지 권한"
        value={project.pageAccess ?? 'off'}
        disabled={busy}
        onChange={(e) =>
          void execute({
            type: 'project.pageAccess',
            project: project.id,
            access: e.target.value as NonNullable<Project['pageAccess']>,
          })
        }
      >
        <option value="off">허용 안 함</option>
        <option value="read">조회만</option>
        <option value="edit">조회 및 편집</option>
      </select>
      <p className="hint">
        이 프로젝트의 Durable 대화와 봇에 적용됩니다. 조회를 허용하면 앱의 화면 데이터와 프롬프트 본문이
        모델에 전달될 수 있습니다. 편집은 별도 승인 없이 보드 앱과 페이지를 만들고 페이지 이름과 보드 항목을
        바꿀 수 있습니다. 단체방과 자동화는 제외됩니다.
      </p>
    </section>
  )
}

export function WorkPageView({ page }: { page: WorkPage }) {
  const { execute, busy, go, state } = useOrbit()
  // A live projection can change without a write to project_pages.
  const { data, failed } = useData<PageContent>('pages/' + page.id, page.revision, state)
  const [title, rename] = useState<string | null>(null)
  const [removing, remove] = useState(false)
  const current = data?.revision === page.revision
  return (
    <article className="page work-page">
      <button className="plain parent-link" onClick={() => go('project', page.project)}>
        <ArrowLeft />
        {page.project}
      </button>
      <div className="subhead">
        {title === null ? (
          <h1>
            <button className="plain" title="이름 변경" onClick={() => rename(page.name)}>
              {page.name}
            </button>
          </h1>
        ) : (
          <form
            className="page-create"
            onSubmit={async (e) => {
              e.preventDefault()
              if (await execute({ type: 'page.rename', id: page.id, revision: page.revision, name: title }))
                rename(null)
            }}
          >
            <input
              value={title}
              aria-label="페이지 이름"
              maxLength={72}
              onChange={(e) => rename(e.target.value)}
            />
            <button disabled={busy || !title.trim()}>저장</button>
            <button type="button" onClick={() => rename(null)}>
              취소
            </button>
          </form>
        )}
        <Icon label="페이지 삭제" onClick={() => remove(true)}>
          <Trash2 />
        </Icon>
      </div>
      {removing && (
        <div className="page-create">
          <span>이 페이지와 항목을 삭제할까요?</span>
          <button onClick={() => remove(false)}>취소</button>
          <button
            disabled={busy}
            onClick={async () => {
              if (await execute({ type: 'page.remove', id: page.id, revision: page.revision }))
                go('project', page.project)
            }}
          >
            삭제
          </button>
        </div>
      )}
      {failed ? (
        <p role="alert">페이지를 열지 못했습니다.</p>
      ) : !data ? (
        <p>불러오는 중…</p>
      ) : (
        <div inert={!current}>
          <PageBody page={data} />
        </div>
      )}
    </article>
  )
}

// Rendering is optional. A new host view is inspectable even before it has a specialized UI.
const renderers: Partial<Record<AppView['definition']['kind'], ComponentType<{ page: PageContent }>>> = {
  board: Board,
  prompt: PromptPage,
  threads: Listing,
  runs: Listing,
}
function PageBody({ page }: { page: PageContent }) {
  const Renderer = renderers[page.definition.kind]
  return Renderer ? (
    <Renderer page={page} />
  ) : (
    <pre className="copy">{JSON.stringify({ definition: page.definition, items: page.items }, null, 2)}</pre>
  )
}

function Board({ page }: { page: PageContent }) {
  const { busy, execute } = useOrbit()
  const [draft, set] = useState<Record<number, string>>({})
  if (page.definition.kind !== 'board') return null
  const { columns } = page.definition
  const ref = { id: page.id, revision: page.revision }
  return (
    <div className="work-board">
      {columns.map((col, i) => {
        const items = (page.items as BoardItem[]).filter((item) => item.column === i)
        const title = draft[i] ?? ''
        return (
          <section key={i}>
            <h2>
              {col} <small>{items.length}</small>
            </h2>
            {items.map((item) => (
              <div key={item.id} className="board-item">
                <div>{item.title}</div>
                <div className="actions">
                  <select
                    aria-label={item.title + ' 상태'}
                    disabled={busy}
                    value={i}
                    onChange={(e) =>
                      void execute({
                        type: 'page.item',
                        ...ref,
                        item: item.id,
                        title: item.title,
                        column: Number(e.target.value),
                      })
                    }
                  >
                    {columns.map((v, j) => (
                      <option key={j} value={j}>
                        {v}
                      </option>
                    ))}
                  </select>
                  <Icon
                    label={item.title + ' 삭제'}
                    onClick={() => void execute({ type: 'page.drop', ...ref, item: item.id })}
                  >
                    <Trash2 />
                  </Icon>
                </div>
              </div>
            ))}
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                if (!title.trim()) return
                if (await execute({ type: 'page.item', ...ref, column: i, item: crypto.randomUUID(), title }))
                  set((old) => (old[i] === title ? { ...old, [i]: '' } : old))
              }}
            >
              <input
                aria-label={col + '에 항목 추가'}
                maxLength={240}
                value={title}
                placeholder="항목 추가"
                onChange={(e) => set({ ...draft, [i]: e.target.value })}
              />
              <button aria-label={col + '에 저장'} disabled={busy || !title.trim()}>
                <Plus />
              </button>
            </form>
          </section>
        )
      })}
    </div>
  )
}

function PromptPage({ page }: { page: PageContent }) {
  const { state, execute, go, busy, edit } = useOrbit()
  const threads = state.threads.filter(
    (t) => t.project === page.project && t.kind === 'project' && !t.paused && !t.archived,
  )
  const [thread, choose] = useState('')
  const [input, set] = useState('')
  return (
    <section>
      <p className="copy">{page.definition.kind === 'prompt' && page.definition.instructions}</p>
      {!threads.length ? (
        <button onClick={() => edit({ kind: 'session', project: page.project })}>프로젝트 대화 만들기</button>
      ) : (
        <form
          className="page-create"
          onSubmit={async (e) => {
            e.preventDefault()
            if (
              await execute({
                type: 'app.run',
                app: page.app,
                project: page.project,
                action: page.action,
                thread,
                input,
                request: crypto.randomUUID(),
              })
            )
              go('thread', thread)
          }}
        >
          <select aria-label="요청할 대화" value={thread} onChange={(e) => choose(e.target.value)} required>
            <option value="">대화 선택</option>
            {threads.map((t) => (
              <option value={t.id} key={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <input
            aria-label="추가 요청"
            placeholder="추가 요청 (선택)"
            value={input}
            onChange={(e) => set(e.target.value)}
            maxLength={5000}
          />
          <button className="primary" disabled={!thread || busy}>
            대화로 보내기
          </button>
        </form>
      )}
    </section>
  )
}

function Listing({ page }: { page: PageContent }) {
  const { go } = useOrbit()
  const data = page.items as { id: string; name: string; title?: string; phase?: Phase; thread?: string }[]
  if (!data.length) return <p className="hint">아직 표시할 항목이 없습니다.</p>
  return (
    <section>
      {data.map((row) => (
        <button className="link-row" key={row.id} onClick={() => go('thread', row.thread ?? row.id)}>
          <span className="truncate">{row.title || row.name}</span>
          {row.phase && <small>{phaseLabels[row.phase]}</small>}
        </button>
      ))}
    </section>
  )
}
