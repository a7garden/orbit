import { Dropdown } from '../../web/dropdown.tsx'
import { Blocks, Check, Plus } from 'lucide-react'
import { askConfirm } from '../../web/confirm.ts'
import { useMemo, useState } from 'react'
import { useOrbit } from '../../web/ui.tsx'
import { useResource } from '../../web/resource.ts'
import { phaseLabels, type Phase } from '../../shared/model.ts'
import { definitions, type PluginPackage } from './contract.ts'

type Release = { manifest: PluginPackage; digest: string }
type Head = {
  id: string
  name: string
  version: number
  revision: string
  enabled: boolean
  agentEdit: boolean
  policy: { access: 'off' | 'inherit' | 'read' | 'edit'; operations?: string[] }
  operations: string[]
  versions: { version: number; digest: string }[]
}
type Draft = { id: string; prompt: string; phase: Phase; preview?: Release; error?: string; text?: string }
export function Changes({ before, after }: { before: PluginPackage; after: PluginPackage }) {
  const prior = definitions(before),
    next = definitions(after)
  const differences: string[] = []
  if (before.agentEdit !== after.agentEdit)
    differences.push(after.agentEdit ? '봇의 항목 편집 허용 요청' : '봇의 항목 편집 해제')
  for (const old of prior)
    if (!next.some((p) => p.id === old.id)) differences.push('페이지 유형 삭제 · ' + old.name)
  for (const def of next) {
    const old = prior.find((p) => p.id === def.id)
    if (!old) {
      differences.push('페이지 유형 추가 · ' + def.name)
      continue
    }
    if (def.name !== old.name) differences.push(old.name + ' → ' + def.name)
    for (const f of old.fields)
      if (!def.fields.some((n) => n.key === f.key))
        differences.push(old.name + ' · ' + f.label + ' 필드 제거')
    for (const f of def.fields) {
      const was = old.fields.find((n) => n.key === f.key)
      if (!was || JSON.stringify(f) !== JSON.stringify(was))
        differences.push(def.name + ' · ' + f.label + ' 필드 ' + (was ? '변경' : '추가'))
    }
    if (JSON.stringify(old.view) !== JSON.stringify(def.view))
      differences.push(def.name + ' · 화면 또는 빠른 작업 변경')
  }
  return (
    <div className="release-changes">
      <strong>
        v{before.version} → v{after.version}
      </strong>
      {differences.length ? (
        <ul>
          {differences.map((d, i) => (
            <li key={i}>{d}</li>
          ))}
        </ul>
      ) : (
        <p>필드와 화면 구성은 동일합니다.</p>
      )}
      {after.migration && (
        <p>
          데이터 이전 · v{after.migration.from}에서 {after.migration.steps.length}개 변경
        </p>
      )}
      <details>
        <summary>기존 정의 확인</summary>
        <pre className="copy">{JSON.stringify(before, null, 2)}</pre>
      </details>
    </div>
  )
}
function Permissions({ project, head }: { project: string; head: Head }) {
  const { execute, busy } = useOrbit()
  const [access, select] = useState(head.policy.access)
  const [choices, choose] = useState(head.policy.operations)
  const changed =
    access !== head.policy.access ||
    (access === 'edit' && JSON.stringify(choices) !== JSON.stringify(head.policy.operations))
  return (
    <div className="studio-policy">
      <label>
        봇 권한
        <Dropdown value={access} onChange={(e) => select(e.target.value as typeof access)}>
          <option value="inherit">프로젝트 기본값</option>
          <option value="off">차단</option>
          <option value="read">조회만</option>
          {head.agentEdit && <option value="edit">편집 범위 지정</option>}
        </Dropdown>
      </label>
      <p className="hint">
        프로젝트 권한과 패키지가 모두 허용한 범위에서만 작동합니다.{' '}
        {head.agentEdit ? '' : '이 패키지는 봇의 항목 편집을 허용하지 않습니다.'}
      </p>
      {access === 'edit' && (
        <>
          <label>
            <input
              type="checkbox"
              checked={!choices}
              onChange={(e) => choose(e.target.checked ? undefined : [])}
            />
            페이지 생성·이름 변경과 모든 항목 작업
          </label>
          {choices &&
            head.operations.map((op) => (
              <label key={op}>
                <input
                  type="checkbox"
                  checked={choices.includes(op)}
                  onChange={(e) =>
                    choose(e.target.checked ? [...choices, op] : choices.filter((v) => v !== op))
                  }
                />
                {op}
              </label>
            ))}
        </>
      )}
      <button
        disabled={busy || !changed}
        onClick={() =>
          execute({
            type: 'plugin.access',
            project,
            id: head.id,
            current: head.version,
            revision: head.revision,
            access,
            operations: access === 'edit' ? choices : undefined,
          })
        }
      >
        권한 저장
      </button>
    </div>
  )
}
function Releases({
  head,
  project,
  load,
  onChange,
}: {
  head: Head
  project: string
  load: (value: string) => void
  onChange: () => void
}) {
  const { execute, busy, state } = useOrbit()
  const editable =
    head.enabled &&
    head.agentEdit &&
    state.projects.find((p) => p.id === project)?.pageAccess === 'edit' &&
    (head.policy.access === 'inherit' ||
      (head.policy.access === 'edit' && head.policy.operations?.length !== 0))
  const [target, select] = useState(head.version)
  const path = (version: number) =>
    'plugins/release?' + new URLSearchParams({ project, id: head.id, version: String(version) })
  const prior = useResource<Release>(path(head.version), head.revision)
  const selected = useResource<Release>(target === head.version ? undefined : path(target), head.revision)
  const preview = target === head.version ? prior : selected
  const value = preview?.data
  return (
    <div className="studio-release">
      <div className="studio-row">
        <strong>{head.name}</strong>
        <small>
          {head.id} ·{' '}
          {editable ? (head.policy.operations ? '봇 편집 범위 제한' : '봇 편집 허용') : '봇 편집 안 함'}
        </small>
        {head.enabled && (
          <button
            disabled={busy}
            onClick={async () => {
              if (!(await askConfirm(head.name + ' 사용을 중지할까요? 저장한 항목과 버전은 유지됩니다.')))
                return
              if (await execute({ type: 'plugin.disable', id: head.id, current: head.version, project }))
                onChange()
            }}
          >
            사용 중지
          </button>
        )}
      </div>
      <Permissions project={project} head={head} />
      <label>
        검토할 버전
        <Dropdown value={target} onChange={(e) => select(Number(e.target.value))}>
          {head.versions.map((v) => (
            <option value={v.version} key={v.version}>
              v{v.version}
              {v.version === head.version ? ' (현재)' : ''}
            </option>
          ))}
        </Dropdown>
      </label>
      {preview?.failed && <p role="alert">버전을 불러오지 못했습니다.</p>}
      {value && prior?.data && (
        <>
          {target !== head.version && <Changes before={prior.data.manifest} after={value.manifest} />}
          <details>
            <summary>
              v{target} 정의 · 봇 항목 편집 {value.manifest.agentEdit ? '허용' : '차단'}
            </summary>
            <pre className="copy">{JSON.stringify(value.manifest, null, 2)}</pre>
          </details>
          <div className="studio-row">
            <button
              disabled={busy}
              onClick={() =>
                load(
                  JSON.stringify(
                    { ...value.manifest, version: head.versions[0].version + 1, migration: undefined },
                    null,
                    2,
                  ),
                )
              }
            >
              다음 버전 편집
            </button>
            {(!head.enabled || target !== head.version) && (
              <button
                disabled={busy}
                onClick={async () => {
                  if (
                    !(await askConfirm(
                      head.name +
                        ' v' +
                        target +
                        (target === head.version ? '을 다시 사용할까요?' : ' 정의를 복원할까요?') +
                        (value.manifest.agentEdit ? ' 권한이 있는 봇은 항목을 편집할 수 있습니다.' : ''),
                    ))
                  )
                    return
                  if (
                    await execute({
                      type: 'plugin.restore',
                      project,
                      id: head.id,
                      version: target,
                      current: head.version,
                      approve: value.digest,
                    })
                  )
                    onChange()
                }}
              >
                v{target} {target === head.version ? '다시 사용' : '정의 복원'}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  )
}
export function Studio({
  create,
  mode,
  project,
  load,
  installed,
  locked,
}: {
  project: string
  load: (value: string) => void
  installed: () => void
  locked: boolean
  create: () => void
  mode: 'ai' | 'manage' | undefined
}) {
  const { state, busy, execute } = useOrbit()
  const open = !!mode
  const [prompt, write] = useState('')
  const [thread, select] = useState('')
  const [app, choose] = useState('')
  const [head, manage] = useState('')
  const candidates = state.threads.filter(
    (t) => t.project === project && !t.archived && !t.paused && t.kind !== 'room',
  )
  const target = candidates.find((t) => t.id === thread) ?? candidates[0]
  const query = '?' + new URLSearchParams({ project })
  const [retry, refresh] = useState(0)
  const version = useMemo(() => ({ state, retry }), [state, retry])
  const packages = useResource<Head[]>(open ? 'plugins/installed' + query : undefined, version)
  const drafts = useResource<Draft[]>(mode === 'ai' ? 'plugins/drafts' + query : undefined, version)
  const list = packages?.data ?? []
  const current = list.find((p) => p.id === head) ?? list[0]
  return (
    <div className="studio" hidden={!open}>
      {packages?.failed && (
        <p role="alert">
          설치 목록을 불러오지 못했습니다.{' '}
          <button type="button" onClick={() => refresh((i) => i + 1)}>
            다시 시도
          </button>
        </p>
      )}
      {mode === 'ai' && (
        <>
          {candidates.length ? (
            <>
              <p className="hint">
                선택한 모델에 요청과 수정할 패키지 정의만 보냅니다. 기존 대화, 페이지 항목과 코딩 도구는
                사용하지 않습니다.{' '}
                {state.mode === 'preview'
                  ? '미리보기에서는 예시 초안이 생성됩니다.'
                  : '모델 사용료가 발생할 수 있습니다.'}
              </p>
              <div className="studio-row">
                <label>
                  모델을 사용할 대화
                  <Dropdown value={target?.id} onChange={(e) => select(e.target.value)}>
                    {candidates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </Dropdown>
                </label>
                <label>
                  초안 대상
                  <Dropdown value={app} onChange={(e) => choose(e.target.value)}>
                    <option value="">새 데이터 앱</option>
                    {list.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} · v{p.version}
                      </option>
                    ))}
                  </Dropdown>
                </label>
              </div>
              <label>
                만들고 싶은 기능
                <textarea
                  rows={3}
                  value={prompt}
                  maxLength={4000}
                  placeholder="어떤 데이터를 보고 무엇을 바꾸고 싶나요?"
                  onChange={(e) => write(e.target.value)}
                />
              </label>
              <button
                disabled={!target || !prompt.trim() || state.mode === 'offline' || busy || locked}
                onClick={async () => {
                  if (
                    await execute({
                      type: 'studio.generate',
                      request: crypto.randomUUID(),
                      thread: target.id,
                      project,
                      prompt,
                      app: app || undefined,
                    })
                  )
                    write('')
                }}
              >
                AI 초안 요청
              </button>
            </>
          ) : (
            <p className="hint">AI 초안을 요청하려면 이 프로젝트에서 대화를 먼저 시작하세요.</p>
          )}
          {drafts?.failed && <p role="alert">초안 목록을 불러오지 못했습니다.</p>}
          {drafts?.data?.map((d) => (
            <div className="studio-draft" key={d.id}>
              <div className="studio-row">
                <span className="truncate">{d.prompt}</span>
                <small>{phaseLabels[d.phase]}</small>
                {d.preview ? (
                  <button
                    disabled={locked || busy}
                    onClick={() => load(JSON.stringify(d.preview?.manifest, null, 2))}
                  >
                    초안 미리보기
                  </button>
                ) : d.text ? (
                  <button disabled={locked || busy} onClick={() => load(d.text!)}>
                    JSON 수정
                  </button>
                ) : null}
              </div>
              {d.error && <p role="alert">{d.error}</p>}
            </div>
          ))}
        </>
      )}
      {mode === 'manage' && !packages && <p role="status">설치 목록을 불러오는 중…</p>}
      {mode === 'manage' && packages?.data && !current && (
        <div className="sdk-empty">
          <Blocks size={26} aria-hidden />
          <strong>아직 설치한 데이터 앱이 없습니다</strong>
          <p>양식으로 앱을 만들거나 JSON을 불러와 설치 전에 미리 볼 수 있습니다.</p>
          <button type="button" className="primary" disabled={busy || locked} onClick={create}>
            <Plus size={15} />새 앱 만들기
          </button>
        </div>
      )}
      {mode === 'manage' && current && (
        <>
          <div className="sdk-installed" role="group" aria-label="설치한 데이터 앱">
            {list.map((p) => (
              <button
                type="button"
                key={p.id}
                aria-pressed={p.id === current.id}
                onClick={() => manage(p.id)}
              >
                <Blocks size={16} />
                <span>
                  {p.name} <small>v{p.version}</small>
                </span>
                <small>{p.enabled ? '사용 중' : '중지됨'}</small>
                <Check
                  size={15}
                  aria-hidden
                  style={{ visibility: p.id === current.id ? 'visible' : 'hidden' }}
                />
              </button>
            ))}
          </div>
          <Releases
            key={current.id + ':' + current.revision}
            project={project}
            head={current}
            load={load}
            onChange={installed}
          />
        </>
      )}
    </div>
  )
}
