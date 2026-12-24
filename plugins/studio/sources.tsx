import { useState } from 'react'
import { AppIcon } from './icons.tsx'
import { useOrbit } from '../../web/ui.tsx'
import { packageSource, type Library } from './contract.ts'

export function Sources({
  project,
  library,
  pick,
}: {
  project: string
  library: Library
  pick: (id: string) => void
}) {
  const [source, write] = useState('')
  const [loading, start] = useState(false)
  const [status, tell] = useState('')
  const { busy, execute } = useOrbit()
  const sources = Object.entries(library.sources)
  async function load(input: string, catalog = false) {
    if (!packageSource.safeParse(input).success)
      return tell('npm:패키지 또는 github:소유자/저장소 형식으로 입력하세요.')
    start(true)
    tell('')
    try {
      const response = await fetch('/api/studio/source', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Orbit-Client': '1' },
        body: JSON.stringify({ source: input, catalog }),
      })
      const result = await response.json()
      if (!response.ok) return tell(result.error)
      if (catalog) {
        if (await execute({ type: 'studio.channel', project, source: input, catalog: result })) write('')
        return
      }
      if (result.version === library.sources[input]?.version) return tell('이미 최신 버전입니다.')
      const parent = library.sources[input]?.id
      const id = await execute({
        type: 'studio.import',
        project,
        bundle: result.bundle,
        source: input,
        parent,
      })
      if (id) {
        write('')
        pick(id)
      }
    } catch {
      tell('패키지를 가져오지 못했습니다.')
    } finally {
      start(false)
    }
  }
  return (
    <details className="app-package">
      <summary>마켓 · npm 및 GitHub{sources.length ? ' · ' + sources.length : ''}</summary>
      <p>공개 패키지의 orbit.json을 불러옵니다. 미리보기와 권한을 확인한 뒤 설치하세요.</p>
      <form
        className="studio-entry"
        onSubmit={(e) => {
          e.preventDefault()
          void load(source.trim())
        }}
      >
        <input
          placeholder="npm:패키지 또는 github:소유자/저장소"
          aria-label="앱 소스"
          maxLength={200}
          value={source}
          onChange={(e) => write(e.target.value)}
        />
        <button disabled={busy || loading || !source.trim()}>앱 가져오기</button>
        <button
          type="button"
          disabled={busy || loading || !source.trim()}
          onClick={() => void load(source.trim(), true)}
        >
          마켓 연결
        </button>
      </form>
      {Object.entries(library.channels).map(([key, catalog]) => (
        <details key={key}>
          <summary>
            {catalog.name} · {catalog.apps.length}
          </summary>
          <div className="studio-entry">
            <span>{key}</span>
            <button disabled={loading || busy} onClick={() => void load(key, true)}>
              새로고침
            </button>
            <button
              className="plain"
              disabled={loading || busy}
              onClick={() => void execute({ type: 'studio.channel', project, source: key, catalog: null })}
            >
              연결 해제
            </button>
          </div>
          {catalog.apps.map((app) => (
            <div className="studio-entry" key={app.source}>
              <AppIcon icon={app.icon ?? app.name} />
              <span>
                {app.name}
                <small>
                  {app.description} · {app.source}
                </small>
              </span>
              <button disabled={busy || loading} onClick={() => void load(app.source)}>
                {library.sources[app.source] ? '업데이트 확인' : '검토하기'}
              </button>
            </div>
          ))}
        </details>
      ))}
      {sources.map(([key, item]) => (
        <div className="studio-entry" key={key}>
          <span>
            {item.name}
            <small>
              {key} · {item.version.slice(0, 8)}
            </small>
          </span>
          <button disabled={busy || loading} onClick={() => void load(key)}>
            업데이트 확인
          </button>
        </div>
      ))}
      <small role="status">{loading ? '패키지를 읽고 있습니다…' : status}</small>
    </details>
  )
}
