import { useState } from 'react'
import { Check, Choice, Row, Toggle, useHost } from './controls.tsx'
import { EngineFields } from '../../web/engines.tsx'
import { useOrbit } from '../../web/ui.tsx'
import { AgentPreferences, usePi } from '../../web/pi-controls.tsx'
import { active, codingTools, type CodingTool, type Thread } from '../../shared/model.ts'
import { forThread, type HostPolicy, type Override, type Surface } from '../../shared/preferences.ts'
import { chooseSurface } from '../../web/preferences.ts'
import { ProjectTools } from '../work-pages/pages.tsx'
import { Access } from '../../web/device.tsx'

const surfaces = [
  ['chat', '채팅'],
  ['terminal', '터미널'],
] as const
const labels = { read: '읽기', write: '쓰기', edit: '편집', bash: '셸 실행' }
function Tools({
  value,
  parent,
  change,
}: {
  value: readonly CodingTool[]
  parent: readonly CodingTool[]
  change: (v: CodingTool[]) => void
}) {
  const { busy } = useOrbit()
  return (
    <>
      <div className="tool-checks">
        {codingTools.map((k) => (
          <label key={k}>
            <input
              type="checkbox"
              checked={parent.includes(k) && value.includes(k)}
              disabled={!parent.includes(k) || busy}
              onChange={(e) =>
                change(codingTools.filter((t) => (t === k ? e.target.checked : value.includes(t))))
              }
            />
            {labels[k]}
          </label>
        ))}
      </div>
      <small>
        다음 요청부터 적용됩니다. 셸 실행은 파일도 읽고 쓸 수 있습니다. 도구 제한은 운영체제의 격리 기능이
        아닙니다.
      </small>
    </>
  )
}
type Topic = 'sessions' | 'agent' | 'access' | 'browser'
export function Scope({ topic }: { topic: Topic }) {
  const { state, execute, busy } = useOrbit()
  const { policy } = useHost()
  const { data } = usePi()
  const [selection, set] = useState('')
  const options: [string, string][] = [
    ...state.projects.map((p) => ['p:' + p.id, '프로젝트 · ' + p.id] as [string, string]),
    ...state.threads
      .filter((t) => !t.archived && (t.kind !== 'room' || topic === 'sessions'))
      .map(
        (t) =>
          [
            't:' + t.id,
            (t.kind === 'staff' ? '봇' : t.kind === 'room' ? '단체방' : '세션') + ' · ' + t.name,
          ] as [string, string],
      ),
  ]
  const selected = options.some(([v]) => v === selection) ? selection : options[0]?.[0]
  const thread = selected?.startsWith('t:')
    ? state.threads.find((t) => t.id === selected.slice(2))
    : undefined
  const project = state.projects.find((p) => p.id === (thread ? thread.project : selected?.slice(2)))
  const local = thread ? thread.policy : project?.policy
  const parent = thread ? project?.policy : undefined
  const save = (patch: Override) => {
    if (thread) return execute({ type: 'preferences.thread', id: thread.id, patch })
    if (project) return execute({ type: 'preferences.project', project: project.id, patch })
  }
  if (!selected) return null
  const sites = local?.blockedSites ?? []
  return (
    <section>
      <h2>프로젝트와 대화별 설정</h2>
      <Choice title="적용 대상" options={options} value={selected} change={set} disabled={busy} />
      {topic === 'sessions' && (
        <>
          <Choice
            title="열기 방식"
            value={local?.surface ?? ''}
            disabled={busy}
            options={[
              ['', '상위 설정 · ' + ((parent?.surface ?? policy.surface) === 'terminal' ? '터미널' : '채팅')],
              ...surfaces,
            ]}
            change={(v) => {
              void save({ surface: v ? (v as Surface) : null })
            }}
          />
          {thread && (
            <Row
              key={thread.id}
              title="이 기기에 기억한 방식"
              hint="마지막 방식이 저장되어 있으면 위 설정보다 먼저 적용됩니다."
            >
              <button
                onClick={(e) => {
                  chooseSurface(thread.id)
                  e.currentTarget.textContent = '초기화됨'
                }}
              >
                초기화
              </button>
            </Row>
          )}
        </>
      )}
      {topic === 'agent' && (
        <ModelChoice
          value={thread ? thread.model : local?.model}
          inherit={parent?.model ?? policy.model ?? data?.defaultModel}
          change={(model) =>
            thread ? execute({ type: 'model.pick', id: thread.id, model }) : save({ model })
          }
        />
      )}
      {topic === 'access' && (
        <>
          <Toggle
            title="실행 전 승인 요청"
            hint="대화·업무 요청을 보내기 전 확인합니다. 개별 도구 실행을 승인하는 기능은 아닙니다."
            disabled={busy || !!parent?.approve}
            value={!!(parent?.approve || local?.approve)}
            change={(approve) => void save({ approve })}
          />
          {(
            [
              ['native', 'Mac 앱 제어 요청'],
              ['browser', '브라우저 제어 요청'],
              ['pages', '작업 페이지 도구 사용'],
            ] as const
          ).map(([k, title]) => (
            <Toggle
              key={k}
              title={title}
              hint={
                parent?.[k] === false
                  ? '프로젝트에서 차단했습니다.'
                  : k === 'pages'
                    ? '프로젝트의 작업 페이지 허용 범위에서만 사용합니다.'
                    : '실제 제어는 별도로 허용해야 합니다.'
              }
              disabled={busy || parent?.[k] === false}
              value={parent?.[k] !== false && local?.[k] !== false}
              change={(v) => void save({ [k]: v })}
            />
          ))}
          {thread && (
            <>
              <Row
                title="코딩 도구"
                hint={local?.tools ? '이 대화에서 추가로 제한합니다.' : '상위 설정을 따릅니다.'}
              >
                <button disabled={busy || !local?.tools} onClick={() => void save({ tools: null })}>
                  상위 설정 사용
                </button>
              </Row>
              <Tools
                parent={policy.tools.filter((t) => !project?.codingTools || project.codingTools.includes(t))}
                value={local?.tools ?? codingTools}
                change={(tools) => void save({ tools })}
              />
            </>
          )}
          {!thread && project && <ProjectTools project={project} />}
        </>
      )}
      {topic === 'browser' && (
        <>
          <p className="hint">
            모든 사이트에서 제어를 요청할 때마다 확인합니다. 아래 사이트는 봇 제어를 차단하고 직접 조작만
            허용합니다.
          </p>
          {parent?.blockedSites?.map((s) => (
            <Row key={s} title={s}>
              <small>프로젝트에서 차단</small>
            </Row>
          ))}
          {sites.map((s) => (
            <Row key={s} title={s}>
              <button
                disabled={busy}
                onClick={() => void save({ blockedSites: sites.filter((v) => v !== s) })}
              >
                차단 해제
              </button>
            </Row>
          ))}
          <form
            className="option-inline"
            key={selected}
            onSubmit={async (e) => {
              e.preventDefault()
              const form = e.currentTarget
              const field = form.elements.namedItem('origin') as HTMLInputElement
              try {
                const url = new URL(field.value)
                if (
                  !['https:', 'http:'].includes(url.protocol) ||
                  url.username ||
                  url.password ||
                  url.origin.length > 256
                )
                  throw Error()
                if (await save({ blockedSites: [...new Set([...sites, url.origin])] })) form.reset()
              } catch {
                field.setCustomValidity('http 또는 https 사이트 주소를 입력하세요.')
                field.reportValidity()
              }
            }}
          >
            <input
              type="url"
              aria-label="제어 차단 사이트"
              placeholder="https://example.com"
              name="origin"
              required
              onInput={(e) => e.currentTarget.setCustomValidity('')}
            />
            <button disabled={busy}>사이트 차단</button>
          </form>
          {thread && <ClearBrowser key={thread.id} thread={thread} />}
        </>
      )}
    </section>
  )
}
function ClearBrowser({ thread }: { thread: Thread }) {
  const [note, say] = useState('')
  const [busy, wait] = useState(false)
  async function clear() {
    if (
      !confirm(
        thread.name +
          ' 브라우저의 쿠키, 로그인 상태, 사이트 데이터를 모두 지울까요? 이 작업은 되돌릴 수 없습니다.',
      )
    )
      return
    wait(true)
    try {
      const r = await fetch('/api/browser/' + thread.id + '/clear', {
        method: 'POST',
        headers: { 'X-Orbit-Client': '1', 'X-Orbit-Confirm': thread.id },
      })
      say(r.ok ? '브라우저 데이터를 지웠습니다.' : (await r.json()).error)
    } catch {
      say('결과를 확인하지 못했습니다.')
    } finally {
      wait(false)
    }
  }
  return (
    <Row
      title="이 대화의 브라우저 데이터"
      hint={note || '호스트 Mac에서만 지울 수 있습니다. 개인 브라우저에는 영향을 주지 않습니다.'}
    >
      <button disabled={busy || location.hostname !== '127.0.0.1'} onClick={clear}>
        데이터 지우기
      </button>
    </Row>
  )
}
function ModelChoice({
  value,
  change,
  inherit,
}: {
  value?: string | null
  inherit?: string
  change: (model: string | null) => unknown
}) {
  const { data, busy } = usePi()
  const orbit = useOrbit()
  return (
    <Choice
      title="모델"
      value={value ?? ''}
      disabled={busy || orbit.busy || (!data && !value)}
      options={[
        ['', inherit ? '상위 설정 · ' + inherit : 'Pi 기본 모델'],
        ...(value && !data?.models.some((m) => m.key === value)
          ? [[value, value + ' · 확인 필요'] as [string, string]]
          : []),
        ...(data?.models.map((m) => [m.key, m.name + ' · ' + m.key] as [string, string]) ?? []),
      ]}
      change={(v) => change(v || null)}
    />
  )
}
export function Sessions() {
  const { policy, busy, save } = useHost()
  return (
    <>
      <section>
        <EngineFields
          value={policy}
          change={(next) => void save({ engine: next.engine ?? 'orbit', computer: next.computer ?? 'cua' })}
        />
        <Choice
          title="새 세션 열기"
          hint="새 세션을 만들 때 다른 방식을 직접 지정할 수 있습니다."
          value={policy.surface}
          options={surfaces}
          disabled={busy}
          change={(v) => void save({ surface: v as Surface })}
        />
        <Choice
          title="기존 세션 다시 열기"
          value={policy.reopen}
          disabled={busy}
          options={[
            ['last', '마지막 사용 방식'],
            ['ask', '매번 채팅 또는 터미널 선택'],
            ['default', '기본 설정 따르기'],
          ]}
          change={(v) => void save({ reopen: v as HostPolicy['reopen'] })}
        />
        <Toggle
          title="첫 메시지로 세션 이름 짓기"
          hint="이름을 비워 두면 첫 메시지의 앞부분을 사용합니다. 끄면 ‘새 대화’와 번호로 구분합니다."
          value={policy.autoTitle}
          disabled={busy}
          change={(autoTitle) => void save({ autoTitle })}
        />
        <Check field="restore" title="앱을 시작할 때 최근 대화 열기" />
        <Check
          field="confirmClose"
          title="작업 중인 창이나 터미널 연결을 닫기 전에 확인"
          hint="창을 닫아도 호스트의 실행은 계속됩니다. 결과가 불확실한 작업은 자동 재실행하지 않습니다."
        />
      </section>
      <Scope topic="sessions" />
    </>
  )
}
export function PiOptions() {
  const { data, problem, reload, busy } = usePi()
  const { policy, save } = useHost()
  const { state, go } = useOrbit()
  return (
    <>
      <section>
        <div className="subhead">
          <h2>기본 모델</h2>
          <button disabled={busy || state.mode !== 'pi'} onClick={reload}>
            목록 새로고침
          </button>
        </div>
        <ModelChoice value={policy.model} change={(model) => save({ model })} />
        <p className="hint">
          {state.mode !== 'pi'
            ? 'Pi 호스트에 연결하면 모델을 선택할 수 있습니다.'
            : problem
              ? '모델 목록을 읽지 못했습니다.'
              : data
                ? 'Pi 기본값 · ' + (data.defaultModel || '미지정') + ' · 추론 ' + data.thinking
                : '모델 확인 중…'}
        </p>
        <Row title="토큰과 계정 한도">
          <button onClick={() => go('usage')}>사용량 보기</button>
        </Row>
      </section>
      <Scope topic="agent" />
      <AgentPreferences />
    </>
  )
}
export function Execution() {
  const { state, go } = useOrbit()
  const { policy, busy, save } = useHost()
  const running = state.runs.filter((r) => active(r.phase) || r.phase === 'queued' || r.phase === 'approval')
  return (
    <>
      <section>
        <Choice
          title="동시 실행 제한"
          hint="같은 대화의 요청은 순서대로 처리합니다."
          value={policy.parallel}
          options={Array.from({ length: 8 }, (_, i) => [i + 1, i + 1 + '개'] as const)}
          disabled={busy}
          change={(v) => void save({ parallel: Number(v) })}
        />
        <Choice
          title="위임 깊이"
          hint="완료한 답변에서 같은 작업 위치의 다른 봇을 선택합니다. 각 위임은 승인 후 실행됩니다."
          value={policy.delegation}
          disabled={busy}
          options={[
            [0, '허용 안 함'],
            [1, '1단계'],
            [2, '2단계'],
            [3, '3단계'],
            [4, '4단계'],
          ]}
          change={(v) => void save({ delegation: Number(v) })}
        />
        <Toggle
          title="작업 중 Mac 자동 잠자기 방지"
          hint="화면은 꺼질 수 있습니다. Pi 모드에서만 적용됩니다."
          value={policy.awake}
          disabled={busy}
          change={(awake) => void save({ awake })}
        />
        <Choice
          title="유휴 워커 유지 시간"
          hint="완료된 요청의 대기 프로세스만 정리합니다. 대화 내용은 유지됩니다."
          value={policy.idleSeconds}
          options={[
            [0, '즉시 정리'],
            [30, '30초'],
            [60, '1분'],
            [180, '3분'],
            [600, '10분'],
          ]}
          disabled={busy}
          change={(v) => void save({ idleSeconds: Number(v) })}
        />
      </section>
      <section>
        <div className="subhead">
          <h2>진행 및 대기 중 · {running.length}</h2>
          <button onClick={() => go('history')}>작업 기록</button>
        </div>
        {running.map((r) => (
          <Row
            key={r.id}
            title={state.threads.find((t) => t.id === r.thread)?.name ?? '대화'}
            hint={r.title || r.prompt.slice(0, 80)}
          >
            <button onClick={() => go('thread', r.thread)}>
              {r.phase === 'approval' ? '승인 대기' : r.phase === 'queued' ? '대기 중' : '실행 중'}
            </button>
          </Row>
        ))}
      </section>
    </>
  )
}
export function Security() {
  const { policy, save } = useHost()
  return (
    <>
      <section>
        <h2>호스트 도구 허용 범위</h2>
        <Tools value={policy.tools} parent={codingTools} change={(tools) => void save({ tools })} />
      </section>
      <Scope topic="access" />
      <section>
        <h2>Mac 앱 제어</h2>
        <p className="hint">
          Mac 앱 조작은 요청마다 따로 승인합니다. 기기의 권한을 회수하려면 시스템 설정에서 Cua Driver를
          끄세요.
        </p>
        <Access />
      </section>
    </>
  )
}
export function AutomationOptions() {
  const { policy, save, busy } = useHost(),
    { state, go, edit } = useOrbit()
  return (
    <section>
      <Toggle
        title="모든 자동화 실행 전 승인"
        value={policy.requireApproval}
        disabled={busy}
        change={(requireApproval) => void save({ requireApproval })}
        hint="다음 실행 요청부터 적용합니다. 끄면 자동화별 승인 설정을 따릅니다."
      />
      <Row title={'등록된 자동화 · ' + state.automations.filter((a) => !a.archived).length}>
        <button onClick={() => go('automation')}>자동화 관리</button>
      </Row>
      {state.automations
        .filter((a) => !a.archived)
        .map((a) => (
          <Row
            key={a.id}
            title={a.name}
            hint={
              a.paused
                ? '일시 정지'
                : a.approval ||
                    policy.requireApproval ||
                    state.threads.some((t) => t.id === a.thread && forThread(state, t).approve)
                  ? '승인 후 실행'
                  : '자동 실행'
            }
          >
            <button onClick={() => edit({ kind: 'automation', automation: a })}>편집</button>
          </Row>
        ))}
    </section>
  )
}
