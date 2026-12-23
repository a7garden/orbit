import { Studio, Changes } from './studio.tsx'
import { getJSON } from '../../web/resource.ts'
import { useState } from 'react'
import { useOrbit } from '../../web/ui.tsx'
import type { ThingItems } from '../../shared/thing.ts'
import type { Links } from './values.ts'
import { definitions, pluginPackage, type PluginPackage } from './contract.ts'
import { Editor } from './editor.tsx'

export function PackagePreview({ project, installed }: { project: string; installed: () => void }) {
  const { busy, execute } = useOrbit()
  const [source, set] = useState('')
  const [message, notify] = useState('')
  const [loading, wait] = useState(false)
  const [sample, show] = useState<{
    pkg: PluginPackage
    digest: string
    current: number
    latest: number
    before?: PluginPackage
  }>()
  const [samples, fill] = useState<Record<string, ThingItems>>({})
  const [page, select] = useState('entries')
  const defs = sample ? definitions(sample.pkg) : []
  const def = defs.find((d) => d.id === page) ?? defs[0]
  const items = samples[page] ?? []
  const links: Links = {}
  for (const field of def?.fields ?? [])
    if (field.type === 'reference')
      links[field.key] = (samples[field.target] ?? []).map((r) => ({
        id: String(r.id),
        label: String(r[field.display]),
      }))
  function change(fn: (rows: ThingItems) => ThingItems) {
    fill((old) => ({ ...old, [page]: fn(old[page] ?? []) }))
  }
  async function inspect(value = source) {
    notify('')
    show(undefined)
    fill({})
    select('entries')
    wait(true)
    try {
      const pkg = pluginPackage.parse(JSON.parse(value))
      const headers = { 'X-Orbit-Client': '1', 'Content-Type': 'application/json' }
      const [preview, installed] = await Promise.all([
        fetch('/api/plugins/preview', { method: 'POST', headers, body: JSON.stringify(pkg) }),
        fetch('/api/plugins/installed?' + new URLSearchParams({ project }), { headers }),
      ])
      if (!preview.ok || !installed.ok) throw Error()
      const { digest } = await preview.json()
      const existing = (await installed.json()).find((p: { id: string }) => p.id === pkg.id)
      const before = existing
        ? (
            await getJSON<{ manifest: PluginPackage }>(
              'plugins/release?' +
                new URLSearchParams({ project, id: pkg.id, version: String(existing.version) }),
            )
          ).manifest
        : undefined
      show({
        pkg,
        digest,
        before,
        current: existing?.version ?? 0,
        latest: existing?.versions[0]?.version ?? 0,
      })
    } catch (error) {
      const errors = (error as { issues?: { path: unknown[]; message: string }[] })?.issues
      notify(
        errors?.length
          ? errors
              .slice(0, 4)
              .map((i) => i.path.join('.') + ': ' + i.message)
              .join(' · ')
          : '미리보기를 열 수 없습니다. JSON 형식과 서버 연결을 확인하세요.',
      )
    } finally {
      wait(false)
    }
  }
  return (
    <details className="package-preview">
      <summary>플러그인 설치</summary>
      <Studio
        project={project}
        installed={installed}
        locked={loading}
        load={(value) => {
          set(value)
          void inspect(value)
        }}
      />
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
      <button disabled={!source.trim() || loading || busy} onClick={() => inspect()}>
        미리보기
      </button>
      {message && <p role="status">{message}</p>}
      {sample && (
        <>
          <h2 className="preview-name">
            {sample.pkg.name} · {sample.pkg.id} v{sample.pkg.version}
          </h2>
          {sample.before && <Changes before={sample.before} after={sample.pkg} />}
          <p className="hint">미리보기에서 입력한 내용은 저장되지 않습니다.</p>
          {defs.length > 1 && (
            <label>
              미리보기 페이지
              <select value={page} onChange={(e) => select(e.target.value)}>
                {defs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} · {d.id}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Editor
            key={page}
            links={links}
            definition={def}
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
                  : [...rows, { id: crypto.randomUUID(), ...values }],
              )
              return true
            }}
          />
          {def.view?.actions?.map((action) => (
            <p className="hint" key={action.id}>
              {action.label} · {def.fields.find((f) => f.key === action.field)?.label} →{' '}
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
                fill({})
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
