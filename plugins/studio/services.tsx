import { useState } from 'react'
import { useOrbit } from '../../web/ui.tsx'
import { appBundle, type Library, type Design } from './contract.ts'
import { AppFrame } from './frame.tsx'

export function BundleImport({ project }: { project: string }) {
  const { execute, busy } = useOrbit()
  const [error, set] = useState('')
  return (
    <details className="app-package">
      <summary>앱 패키지 가져오기</summary>
      <p className="hint">Orbit 앱 JSON 파일을 검토할 앱에 추가합니다. 설치 전에는 실행하지 않습니다.</p>
      <input
        type="file"
        accept=".json,application/json"
        disabled={busy}
        aria-label="앱 패키지 파일"
        onChange={async (e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (!file) return
          try {
            if (file.size > 240 * 1024) throw Error()
            const bundle = appBundle.parse(JSON.parse(await file.text()))
            if (await execute({ type: 'studio.import', project, bundle })) set('검토할 앱에 추가했습니다.')
          } catch {
            set('유효한 Orbit 앱 패키지인지 확인하세요. 최대 240 KiB입니다.')
          }
        }}
      />
      {error && <small role="status">{error}</small>}
    </details>
  )
}
export function downloadBundle(app: Design) {
  const data = JSON.stringify({
    sdk: 'orbit-app/1',
    name: app.name,
    html: app.html,
    icon: app.icon ?? undefined,
    origins: app.origins,
    methods: app.methods,
    scenarios: app.scenarios,
    dependencies: app.dependencies,
  })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }))
  a.download = 'orbit-app-' + app.id + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
export function Features({ app }: { app: Design }) {
  if (!app.methods?.length && !app.origins?.length) return null
  return (
    <section className="app-feature">
      {app.dependencies?.map((d) => (
        <p key={d}>의존 파일 · {d}</p>
      ))}
      {app.origins?.length ? <p>외부 리소스 · {app.origins.join(', ')} (설치 후 별도 허용)</p> : null}
      {app.methods?.length ? (
        <>
          <p>
            격리된 서버 작업 {app.methods.length}개 · 프로젝트의 편집 권한을 받은 봇은 표시된 작업을 호출할 수
            있습니다.
          </p>
          {app.methods.map((m) => (
            <details key={m.id}>
              <summary>
                {m.id} {m.agent ? ' · 봇 호출 가능' : ''}
                {m.background ? ' · 자동화 연결 가능' : ''}
              </summary>
              <p>{m.description}</p>
              <pre className="copy">{m.body}</pre>
            </details>
          ))}
        </>
      ) : null}
    </section>
  )
}
export function Connections({
  project,
  target,
  app,
  library,
}: {
  project: string
  target?: string
  app: Design
  library: Library
}) {
  const { execute, busy } = useOrbit()
  if (!app.origins?.length) return null
  return (
    <details className="app-feature">
      <summary>
        외부 연결 · {library.network.length}/{app.origins.length} 허용
      </summary>
      <p>
        허용한 사이트의 스크립트가 이 앱에서 실행되고 앱 데이터가 전송될 수 있습니다. 이 페이지의 현재
        버전에만 적용됩니다.
      </p>
      {app.origins.map((origin) => (
        <div key={origin} className="app-permission">
          <span>{origin}</span>
          <button
            disabled={busy}
            onClick={() =>
              void execute({
                type: 'studio.network',
                project,
                page: target,
                release: app.id,
                origin,
                allow: !library.network.includes(origin),
              })
            }
          >
            {library.network.includes(origin) ? '허용 취소' : '연결 허용'}
          </button>
        </div>
      ))}
    </details>
  )
}
export function Plans({
  project,
  app,
  library,
  close,
}: {
  project: string
  app: Design
  library: Library
  close: () => void
}) {
  const { execute, busy, go } = useOrbit()
  return (
    <>
      {library.plans
        .filter((p) => p.release === app.id)
        .map((plan) => (
          <section key={plan.id} className="app-feature">
            <h3>{project} 설치안</h3>
            <p>{plan.summary}</p>
            <details>
              <summary>적용할 설정과 코드</summary>
              <pre className="copy">
                {JSON.stringify({ settings: plan.settings, initial: plan.initial }, null, 2)}
              </pre>
              {plan.html && <pre className="copy">{plan.html}</pre>}
            </details>
            <details>
              <summary>설치 미리보기</summary>
              <AppFrame
                preview
                project={project}
                methods={app.methods}
                html={plan.html ?? app.html}
                setup={plan}
                provider={library.releases.find((d) => d.id === app.id)?.provider}
              />
            </details>
            <div className="app-options">
              <button
                disabled={busy}
                onClick={() => void execute({ type: 'studio.discard', project, plan: plan.id })}
              >
                폐기
              </button>
              <button
                className="primary"
                disabled={busy}
                onClick={async () => {
                  const id = await execute({ type: 'studio.install', project, plan: plan.id })
                  if (id) {
                    close()
                    go('page', id)
                  }
                }}
              >
                이 설정으로 설치
              </button>
            </div>
          </section>
        ))}
    </>
  )
}
