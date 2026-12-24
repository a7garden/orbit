import { Viewer } from '../studio/library.tsx'
import { Dropdown } from '../../web/dropdown.tsx'
import { PackagePreview } from '../records/preview.tsx'
import { webHost } from '../../web/host.ts'
import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  ChevronRight,
  Columns3,
  History,
  MessagesSquare,
  GitPullRequest,
  PanelsTopLeft,
  Plus,
  Trash2,
} from 'lucide-react'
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

const builtinPages: Record<string, [typeof PanelsTopLeft, string]> = {
  'boards/tasks': [Columns3, '작업 보드'],
  'coding/threads': [MessagesSquare, '프로젝트 대화'],
  'coding/recent': [History, '최근 작업'],
  'coding/review': [GitPullRequest, '변경 검토'],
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
          프로젝트 앱 <small>{pages.length}</small>
        </h2>
        <button aria-expanded={creating} onClick={() => show(!creating)}>
          {creating ? (
            '취소'
          ) : (
            <>
              <Plus />앱 추가
            </>
          )}
        </button>
      </div>
      <Viewer project={project.id} />
      {creating && (
        <div className="app-chooser">
          <PackagePreview key={project.id} project={project.id} installed={() => refresh((i) => i + 1)}>
            <CreatePage key={generation} project={project.id} />
          </PackagePreview>
        </div>
      )}
      {pages.map((page) => {
        const [Symbol, label] = builtinPages[page.app + '/' + page.action] ?? [PanelsTopLeft, '맞춤 앱']
        return (
          <button key={page.id} className="link-row project-app" onClick={() => go('page', page.id)}>
            <span className="app-symbol">
              <Symbol />
            </span>
            <span className="app-name">{page.name}</span>
            {page.name !== label && <small>{label}</small>}
            <ChevronRight />
          </button>
        )
      })}
      {!pages.length && !creating && (
        <p className="hint">작업 보드를 추가하거나 새 대화에서 필요한 앱을 만들어 달라고 요청하세요.</p>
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
      className="sdk-page-create"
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
      <fieldset>
        <legend>앱 선택</legend>
        <div className="sdk-page-types">
          {data.flatMap((a) =>
            a.actions.map((item) => {
              const id = a.id + '/' + item.id
              const Symbol = builtinPages[id]?.[0] ?? PanelsTopLeft
              return (
                <label key={id}>
                  <input
                    type="radio"
                    name="app-kind"
                    value={id}
                    checked={kind === id}
                    onChange={() => choose(id)}
                  />
                  <Symbol size={16} />
                  <span>
                    {item.name}
                    {!builtinPages[id] && item.name !== a.name && <small>{a.name}</small>}
                  </span>
                </label>
              )
            }),
          )}
        </div>
      </fieldset>
      <div className="sdk-page-name">
        <label>
          페이지 이름
          <input
            aria-label="앱 페이지 이름"
            placeholder={selected?.name}
            value={title}
            onChange={(e) => name(e.target.value)}
            maxLength={72}
          />
        </label>
        <button className="primary" disabled={busy || !selected}>
          추가하고 열기
        </button>
      </div>
    </form>
  )
}

const toolLabels = {
  read: '파일 읽기',
  write: '파일 생성·덮어쓰기',
  edit: '파일 일부 수정',
  bash: '터미널 명령 실행',
}
export function ProjectTools({ project }: { project: Project }) {
  const { execute, busy } = useOrbit()
  const enabled = project.codingTools ?? codingTools
  return (
    <>
      <section>
        <h2>봇의 앱 접근 권한</h2>
        <p className="hint">이 프로젝트의 Orbit 대화와 봇이 앱 데이터를 어디까지 다룰지 정합니다.</p>
        <Dropdown
          className="page-access"
          aria-label="봇의 앱 접근 권한"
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
        </Dropdown>
        <p className="hint">
          조회를 허용하면 앱 데이터와 요청 내용이 모델에 전달될 수 있습니다. 편집을 허용하면 별도 승인 없이
          페이지를 만들고 허용된 항목을 바꿀 수 있습니다. 단체방과 자동화는 제외됩니다.
        </p>
      </section>
      <section>
        <details className="project-file-tools">
          <summary>
            파일과 터미널 권한{' '}
            <small>
              {enabled.length} / {codingTools.length}
            </small>
          </summary>
          <p className="hint">
            다음 요청부터 적용합니다. 전체 설정이나 대화에서 제한한 도구는 여기서 켜도 사용할 수 없습니다.
            도구를 제한한 프로젝트에서는 외부 CLI 대화를 실행할 수 없습니다.
          </p>
          <div className="page-tools">
            {codingTools.map((tool) => (
              <label key={tool}>
                <input
                  type="checkbox"
                  checked={enabled.includes(tool)}
                  disabled={busy}
                  onChange={(e) => {
                    const next = codingTools.filter((t) =>
                      t === tool ? e.target.checked : enabled.includes(t),
                    )
                    void execute({ type: 'project.tools', project: project.id, enabled: next })
                  }}
                />
                <span>{toolLabels[tool]}</span>
                <small>{tool}</small>
              </label>
            ))}
          </div>

          <p className="hint">
            터미널 명령으로도 파일을 읽거나 바꿀 수 있습니다. 이 설정은 폴더 밖 접근을 차단하지 않습니다.
          </p>
        </details>
      </section>
    </>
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
      ) : !data || data.id !== page.id ? (
        <p>불러오는 중…</p>
      ) : (
        <div inert={!current}>
          <Viewer project={page.project} page={data}>
            <PageBody page={data} />
          </Viewer>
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
