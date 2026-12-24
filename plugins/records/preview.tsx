import { AppWindow, PanelsTopLeft, Sparkles, Braces, Settings2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { Dropdown } from '../../web/dropdown.tsx'
import { Designer } from './builder.tsx'
import { examples } from './designer.ts'
import { Studio, Changes } from './studio.tsx'
import { getJSON } from '../../web/resource.ts'
import { appProposal, type AppProposal } from './proposal.ts'
import type { Thread } from '../../shared/model.ts'
import { Reply, ToolProgress, type PendingReply } from '../../web/reply.tsx'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useOrbit } from '../../web/ui.tsx'
import type { ThingItems } from '../../shared/thing.ts'
import type { Links } from './values.ts'
import { definitions, pluginPackage, type PluginPackage } from './contract.ts'
import { Editor } from './editor.tsx'
import { InlineRecords } from '../work-pages/pages.tsx'

export function AppAnswer({
  text,
  thread,
  interactive,
  pending,
  activity,
  allow,
}: {
  text: string
  thread: Thread
  interactive: boolean
  pending?: PendingReply
  activity?: import('../../shared/model.ts').ToolSummary
  allow: boolean
}) {
  const [expanded, expand] = useState<string>()
  const { state, go } = useOrbit()
  const result = useMemo(
    () => (allow ? appProposal(text, thread.project, !!thread.main) : undefined),
    [allow, text, thread.project, thread.main],
  )
  if (!result || !state.projects.some((p) => p.id === result.draft.project))
    return <Reply text={text} interactive={interactive} pending={pending} activity={activity} />
  const { draft, message } = result
  const page = state.pages?.find(
    (p) => p.project === draft.project && p.app === draft.manifest.id && p.action === 'entries',
  )
  return (
    <>
      {message && <Reply text={message} interactive={interactive} />}
      {activity && <ToolProgress saved={activity} />}
      <div className="app-answer">
        <small>{draft.project} · 프로젝트 앱</small>
        <b>{draft.manifest.name}</b>
        {page ? (
          <>
            <div className="actions">
              <button
                aria-expanded={expanded === page.id}
                onClick={() => expand(expanded === page.id ? undefined : page.id)}
              >
                {expanded === page.id ? '앱 접기' : '여기서 사용'}
              </button>
              <button className="plain" onClick={() => go('page', page.id)}>
                작업 탭에서 열기
              </button>
            </div>
            {expanded === page.id && <InlineRecords key={page.id} page={page} />}
          </>
        ) : (
          <PackagePreview project={draft.project} proposal={draft} />
        )}
      </div>
    </>
  )
}
const pageMode = ['page', '앱 선택', AppWindow] as const
const manageMode = ['manage', '설치 관리', Settings2] as const
const authorModes = [
  ['design', '양식으로 만들기', PanelsTopLeft],
  ['ai', 'AI 초안', Sparkles],
  ['json', 'JSON', Braces],
] as const
type Mode = (typeof authorModes)[number][0] | 'page' | 'manage'
export function PackagePreview({
  children,
  settings = false,
  project,
  installed,
  proposal,
}: {
  project: string
  installed?: () => void
  children?: ReactNode
  settings?: boolean
  proposal?: AppProposal
}) {
  const { busy, execute, go } = useOrbit()
  const modes = settings ? [manageMode, ...authorModes] : [pageMode, ...authorModes, manageMode]
  const [mode, switchMode] = useState<Mode>(settings ? 'manage' : children ? 'page' : 'design')
  const designButton = useRef<HTMLButtonElement>(null)
  const [reviewMode, reviewIn] = useState<Mode>(mode)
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
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (!sample) return
    heading.current?.focus({ preventScroll: true })
    heading.current?.scrollIntoView({ block: 'start' })
  }, [sample])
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
  function clear() {
    show(undefined)
    notify('')
  }
  async function inspect(value = source, demo = false, destination = mode) {
    reviewIn(destination)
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
      if (demo) fill({ entries: examples(pkg.fields) })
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
          : error instanceof SyntaxError
            ? 'JSON 문법 오류: ' + error.message
            : '미리보기를 열 수 없습니다. JSON 형식과 서버 연결을 확인하세요.',
      )
    } finally {
      wait(false)
    }
  }
  const content = (
    <>
      {proposal ? (
        <>
          {' '}
          <p className="hint">미리보기는 임시 데이터만 사용하며 외부 서비스에 연결하지 않습니다.</p>
          <button
            disabled={busy || loading}
            onClick={() => (sample ? show(undefined) : inspect(JSON.stringify(proposal.manifest)))}
          >
            {loading ? '확인 중…' : sample ? '미리보기 닫기' : '앱 미리보기'}
          </button>
        </>
      ) : (
        <>
          <div className="sdk-modes" role="group" aria-label="프로젝트 앱 작업">
            {modes.map(
              ([id, label, Icon]) =>
                (id !== 'page' || !!children) && (
                  <button
                    type="button"
                    key={id}
                    ref={id === 'design' ? designButton : undefined}
                    disabled={loading || busy}
                    aria-pressed={mode === id}
                    onClick={() => switchMode(id)}
                  >
                    <Icon size={15} />
                    {label}
                  </button>
                ),
            )}
          </div>
          <div hidden={mode !== 'page'}>{children}</div>
          <Studio
            create={() => {
              switchMode('design')
              designButton.current?.focus()
            }}
            mode={mode === 'ai' || mode === 'manage' ? mode : undefined}
            project={project}
            installed={() => installed?.()}
            locked={loading}
            load={(value) => {
              switchMode('json')
              set(value)
              void inspect(value, false, 'json')
            }}
          />
          <div hidden={mode !== 'design'}>
            <Designer locked={loading || busy} clear={clear} review={(value) => void inspect(value, true)} />
          </div>
          <div className="sdk-manual" hidden={mode !== 'json'}>
            <label>
              데이터 앱 JSON
              <textarea
                rows={7}
                placeholder="SDK 1 JSON을 붙여 넣으세요."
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
          </div>
          {loading && <p role="status">정의와 설치 이력을 확인하는 중…</p>}
        </>
      )}
      <div hidden={mode !== reviewMode}>
        {message && <p role="status">{message}</p>}
        {sample && (
          <>
            <h2 className="preview-name" tabIndex={-1} ref={heading}>
              {sample.pkg.name} · {sample.pkg.id} v{sample.pkg.version}
            </h2>
            {!proposal && (
              <details className="sdk-source">
                <summary>검증된 JSON 보기</summary>
                <textarea
                  aria-label="검증된 JSON"
                  rows={9}
                  readOnly
                  value={JSON.stringify(sample.pkg, null, 2)}
                  onFocus={(e) => e.currentTarget.select()}
                />
              </details>
            )}
            {sample.before && <Changes before={sample.before} after={sample.pkg} />}
            <p className="hint">미리보기에서 입력한 내용은 저장되지 않습니다.</p>
            {defs.length > 1 && (
              <label>
                미리보기 페이지
                <Dropdown value={page} onChange={(e) => select(e.target.value)}>
                  {defs.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} · {d.id}
                    </option>
                  ))}
                </Dropdown>
              </label>
            )}
            {!items.length && !def.fields.some((f) => f.type === 'reference') && (
              <button type="button" disabled={busy} onClick={() => change(() => examples(def.fields))}>
                예시 3개 채우기
              </button>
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
              조회는 프로젝트 설정의 앱 접근 권한을 따릅니다.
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
                  ...(!sample.current ? { createPage: true as const } : {}),
                })
                if (id) {
                  installed?.()
                  if (!sample.current) {
                    if (!proposal) go('page', id)
                    return
                  }
                  notify(sample.pkg.name + ' 업데이트 완료.')
                  show(undefined)
                  set('')
                  fill({})
                }
              }}
            >
              {project}에 {sample.current ? '업데이트' : proposal ? '추가' : '추가하고 열기'}
            </button>
            {sample.pkg.version <= sample.latest && (
              <p role="status">
                {proposal
                  ? '같은 ID의 앱이 이미 있습니다. 프로젝트에서 기존 앱을 확인하세요.'
                  : `최근 배포 버전(v${sample.latest})보다 높은 버전을 입력하세요.`}
              </p>
            )}
          </>
        )}
      </div>
    </>
  )
  return <div className="package-preview">{content}</div>
}
