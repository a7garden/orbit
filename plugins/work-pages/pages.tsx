import { Viewer } from '../studio/library.tsx'
import { Dropdown } from '../../web/dropdown.tsx'
import { webHost } from '../../web/host.ts'
import { useEffect, useState } from 'react'
import { ArrowLeft, Trash2 } from 'lucide-react'
import { codingTools, type PageContent, type Project, type WorkPage } from '../../shared/model.ts'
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
  return (
    <section className="home-apps">
      <Viewer key={project.id} project={project.id} />
    </section>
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
        <Icon label="프로젝트에서 앱 삭제" onClick={() => remove(true)}>
          <Trash2 />
        </Icon>
      </div>
      {removing && (
        <div className="page-create">
          <span>
            이 프로젝트의 앱과 기록을 휴지통으로 옮길까요? 앱 목록과 다른 프로젝트는 그대로 유지됩니다.
          </span>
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
          <Viewer key={page.id} project={page.project} page={data}>
            <PageBody page={data} />
          </Viewer>
        </div>
      )}
    </article>
  )
}

// Load live project data only after an explicit request in the conversation.
// Never mount third-party frames or non-record actions inside a message.
export function InlineRecords({ page }: { page: WorkPage }) {
  const { state } = useOrbit()
  const { data, failed } = useData<PageContent>('pages/' + page.id, page.revision, state)
  if (failed) return <p role="alert">앱을 불러오지 못했습니다. 프로젝트에서 접근 권한을 확인하세요.</p>
  if (!data || data.id !== page.id) return <p role="status">앱을 불러오는 중…</p>
  if (data.definition.kind !== 'records' || data.project !== page.project || data.app !== page.app)
    return <p>이 앱은 작업 탭에서 열어 주세요.</p>
  return (
    <div className="inline-records" inert={data.revision !== page.revision}>
      <PageBody page={data} />
    </div>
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
