import { PackagePreview } from '../records/preview.tsx'
import { webHost } from '../../web/host.ts'
import { useEffect, useState } from 'react'
import { ArrowLeft, PanelsTopLeft, Plus, Trash2 } from 'lucide-react'
import {
  codingTools,
  type PageContent,
  type Project,
  type ProjectApp,
  type WorkPage,
} from '../../shared/model.ts'
import { Icon, useOrbit } from '../../web/ui.tsx'
import '../../web/pages.css'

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
  const [generation, refresh] = useState(0)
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
      {creating && <CreatePage key={generation} project={project.id} />}
      <PackagePreview key={project.id} project={project.id} installed={() => refresh((i) => i + 1)} />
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
          <span>이 페이지와 항목을 보관함으로 옮길까요?</span>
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
function PageBody({ page }: { page: PageContent }) {
  const Renderer = webHost.find('kind', page.definition.kind)
  return Renderer ? (
    <Renderer page={page} />
  ) : (
    <pre className="copy">{JSON.stringify({ definition: page.definition, items: page.items }, null, 2)}</pre>
  )
}
