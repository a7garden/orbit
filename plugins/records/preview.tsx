import { useState } from 'react'
import { useOrbit } from '../../web/ui.tsx'
import type { ThingItems } from '../../shared/thing.ts'
import { definition, pluginPackage, type PluginPackage } from './contract.ts'
import { Editor } from './editor.tsx'

export function PackagePreview({ project, installed }: { project: string; installed: () => void }) {
  const { busy, execute } = useOrbit()
  const [source, set] = useState('')
  const [message, notify] = useState('')
  const [loading, wait] = useState(false)
  const [sample, show] = useState<{ pkg: PluginPackage; digest: string; current: number; latest: number }>()
  const [items, change] = useState<ThingItems>([])
  async function inspect() {
    notify('')
    show(undefined)
    change([])
    wait(true)
    try {
      const pkg = pluginPackage.parse(JSON.parse(source))
      const headers = { 'X-Orbit-Client': '1', 'Content-Type': 'application/json' }
      const [preview, installed] = await Promise.all([
        fetch('/api/plugins/preview', { method: 'POST', headers, body: JSON.stringify(pkg) }),
        fetch('/api/plugins/installed?' + new URLSearchParams({ project }), { headers }),
      ])
      if (!preview.ok || !installed.ok) throw Error()
      const { digest } = await preview.json()
      const existing = (await installed.json()).find((p: { id: string }) => p.id === pkg.id)
      show({ pkg, digest, current: existing?.version ?? 0, latest: existing?.versions[0]?.version ?? 0 })
    } catch {
      notify('미리보기를 열 수 없습니다. JSON 형식과 서버 연결을 확인하세요.')
    } finally {
      wait(false)
    }
  }
  return (
    <details className="package-preview">
      <summary>플러그인 설치</summary>
      <label>
        플러그인 JSON
        <textarea
          rows={4}
          value={source}
          spellCheck={false}
          disabled={loading || busy}
          onChange={(e) => {
            set(e.target.value)
            show(undefined)
            notify('')
          }}
        />
      </label>
      <button disabled={!source.trim() || loading || busy} onClick={inspect}>
        미리보기
      </button>
      {message && <p role="status">{message}</p>}
      {sample && (
        <>
          <h2 className="preview-name">
            {sample.pkg.name} · {sample.pkg.id} v{sample.pkg.version}
          </h2>
          <p className="hint">미리보기에서 입력한 내용은 저장되지 않습니다.</p>
          <Editor
            definition={definition(sample.pkg)}
            items={items}
            busy={busy}
            quick={async (action, id) =>
              change((rows) =>
                rows.map((row) => (row.id === id ? { ...row, [action.field]: action.value } : row)),
              )
            }
            save={async (values, id) => {
              change((rows) =>
                id
                  ? rows.map((r) => (r.id === id ? { id, ...values } : r))
                  : [...rows, { id: String(rows.length + 1), ...values }],
              )
              return true
            }}
          />
          {sample.pkg.view?.actions?.map((action) => (
            <p className="hint" key={action.id}>
              {action.label} · {sample.pkg.fields.find((f) => f.key === action.field)?.label} →{' '}
              {typeof action.value === 'boolean' ? (action.value ? '예' : '아니요') : action.value}
            </p>
          ))}
          <p className="preview-grant">
            {sample.pkg.agentEdit
              ? '편집 권한이 있는 봇은 항목을 추가하고 수정할 수 있습니다.'
              : '봇은 항목을 편집할 수 없습니다.'}{' '}
            조회는 프로젝트의 작업 페이지 권한을 따릅니다.
          </p>
          <button
            className="primary"
            disabled={busy || sample.pkg.version <= sample.latest}
            onClick={async () => {
              const id = await execute({
                type: 'plugin.install',
                project,
                manifest: sample.pkg,
                current: sample.current,
                approve: sample.digest,
              })
              if (id) {
                installed()
                notify(sample.pkg.name + ' 설치 완료. 새 페이지에서 선택하세요.')
                show(undefined)
                set('')
                change([])
              }
            }}
          >
            {project}에 {sample.current ? '업데이트' : '설치'}
          </button>
          {sample.pkg.version <= sample.latest && (
            <p role="status">최근 배포 버전(v{sample.latest})보다 높은 버전을 입력하세요.</p>
          )}
        </>
      )}
    </details>
  )
}
