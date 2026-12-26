import { askConfirm } from '../../web/confirm.ts'
import { useState } from 'react'
import { BarChart3, Clock3, RefreshCw } from 'lucide-react'
import { Check, Choice, Group, NavRow, Row, Segmented, Toggle, useHost } from './controls.tsx'
import { EngineFields } from '../../web/engines.tsx'
import { useOrbit } from '../../web/ui.tsx'
import { AgentPreferences, usePi } from '../../web/pi-controls.tsx'
import { profileLabels } from '../../shared/browser.ts'
import { PiAccounts } from './pi-accounts.tsx'
import { active, codingTools, type CodingTool, type Thread } from '../../shared/model.ts'
import {
  engines,
  engineNames,
  maxParallel,
  forThread,
  type HostPolicy,
  type Override,
  type Surface,
} from '../../shared/preferences.ts'
import { chooseSurface } from '../../web/preferences.ts'
import { ProjectTools } from '../work-pages/pages.tsx'
import { Access, windowsApp } from '../../web/device.tsx'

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
    <div className="settings-card-pad" data-settings-row="">
      <div className="tool-checks">
        {codingTools.map((k) => (
          <label key={k} className="tool-pill">
            <input
              type="checkbox"
              checked={parent.includes(k) && value.includes(k)}
              disabled={!parent.includes(k) || busy}
              onChange={(e) =>
                change(codingTools.filter((t) => (t === k ? e.target.checked : value.includes(t))))
              }
            />
            <span>{labels[k]}</span>
          </label>
        ))}
      </div>
      <small>
        다음 요청부터 적용됩니다. 셸 실행은 파일도 읽고 쓸 수 있으며, 도구 제한은 운영체제 샌드박스가
        아닙니다.
      </small>
    </div>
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
            (t.kind === 'staff' ? '봇' : t.kind === 'room' ? '단체방' : '대화') + ' · ' + t.name,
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
    <Group
      title="프로젝트와 대화별 설정"
      description={
        topic === 'browser'
          ? '지정한 사이트에서는 봇의 브라우저 제어를 차단하고 직접 조작만 허용합니다.'
          : '개별 프로젝트나 대화에서 호스트 기본값을 좁히거나 덮어쓸 수 있습니다.'
      }
    >
      <Choice title="적용 대상" options={options} value={selected} change={set} disabled={busy} />
      {topic === 'sessions' && (
        <>
          {thread?.kind !== 'room' && (
            <div className="settings-card-pad">
              <EngineFields
                bot
                scoped
                parent={parent}
                value={local ?? {}}
                change={(next) => void save(next)}
              />
            </div>
          )}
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
              hint="마지막에 사용한 방식이 저장되어 있으면 위 설정보다 먼저 적용됩니다."
            >
              <button
                className="btn-sm"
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
            hint="대화·업무 요청을 보내기 전 받은함에서 확인합니다. 개별 도구 실행을 가로채는 기능은 아닙니다."
            disabled={busy || !!parent?.approve}
            value={!!(parent?.approve || local?.approve)}
            change={(approve) => void save({ approve })}
          />
          {!thread && (
            <Toggle
              title="실행 전후 파일 비교"
              hint="Git 추적 텍스트 파일을 최대 400개·2 MiB까지 호스트 메모리에 보관합니다. 최근 8회 실행에서 다른 프로그램의 변경도 함께 보일 수 있습니다."
              disabled={busy || location.hostname !== '127.0.0.1'}
              value={!!local?.reviewFiles}
              change={(reviewFiles) => void save({ reviewFiles })}
            />
          )}
          {!thread && (
            <Toggle
              title="Claude Code·Codex 채팅에서 프로젝트 앱 사용"
              hint="이 프로젝트에서 허용한 페이지 조회·편집 도구를 실행 중에만 MCP로 연결합니다."
              disabled={busy}
              value={!!local?.externalApps}
              change={(externalApps) => void save({ externalApps })}
            />
          )}
          <Toggle
            title="도구를 실행할 때마다 확인"
            hint="내장 Pi Durable의 코딩·페이지 도구를 한 번씩 허용합니다. 외장 CLI 채팅과 기존 SDK 세션은 이 설정에서 실행되지 않습니다."
            disabled={busy || !!parent?.confirmTools}
            value={!!(parent?.confirmTools || local?.confirmTools)}
            change={(confirmTools) => void save({ confirmTools })}
          />
          {(
            [
              ['native', '앱 제어 요청'],
              ['browser', '브라우저 제어'],
              ['pages', '작업 페이지 도구 사용'],
            ] as const
          ).map(([k, title]) => (
            <Toggle
              key={k}
              title={title}
              hint={
                parent?.[k] === false
                  ? '상위 프로젝트 설정에서 차단되었습니다.'
                  : k === 'pages'
                    ? '프로젝트의 작업 페이지 허용 범위 안에서만 사용합니다.'
                    : k === 'browser'
                      ? '연결된 브라우저의 현재 페이지에서 봇이 별도 승인 없이 내용을 확인하고 클릭하거나 스크롤할 수 있습니다.'
                      : '실제 제어 시점에는 별도로 허용해야 합니다.'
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
                hint={
                  local?.tools
                    ? '이 대화에서 추가로 도구를 제한하고 있습니다.'
                    : '상위 설정을 그대로 따릅니다.'
                }
              >
                <button
                  className="btn-sm"
                  disabled={busy || !local?.tools}
                  onClick={() => void save({ tools: null })}
                >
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
          {!thread && project && (
            <div className="settings-card-pad" data-settings-row="">
              <ProjectTools project={project} />
            </div>
          )}
        </>
      )}
      {topic === 'browser' && (
        <>
          {parent?.blockedSites?.map((s) => (
            <Row key={s} title={s}>
              <span className="settings-meta-badge">프로젝트에서 차단</span>
            </Row>
          ))}
          {sites.map((s) => (
            <Row key={s} title={s}>
              <button
                className="btn-sm"
                disabled={busy}
                onClick={() => void save({ blockedSites: sites.filter((v) => v !== s) })}
              >
                차단 해제
              </button>
            </Row>
          ))}
          <div className="settings-card-pad" data-settings-row="">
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
              <button className="btn-sm" disabled={busy}>
                사이트 차단
              </button>
            </form>
          </div>
          {thread && <ClearBrowser key={thread.id} thread={thread} />}
        </>
      )}
    </Group>
  )
}

function ClearBrowser({ thread }: { thread: Thread }) {
  const [note, say] = useState('')
  const [busy, wait] = useState(false)
  const profile = thread.browserProfile ?? 'private'
  async function changeProfile(next: string) {
    if (
      next === profile ||
      !(await askConfirm(
        next === 'private'
          ? '이 대화 전용 프로필로 돌아갈까요? 기존 로그인은 각 프로필에 남습니다.'
          : '이 프로필을 선택한 다른 대화와 쿠키와 로그인을 공유합니다. 동시에 한 대화에서만 열 수 있습니다. 변경할까요?',
      ))
    )
      return
    wait(true)
    try {
      const response = await fetch('/api/browser/' + thread.id + '/profile/' + next, {
        method: 'POST',
        headers: { 'X-Orbit-Client': '1', 'X-Orbit-Confirm': thread.id },
      })
      say(response.ok ? '다음에 브라우저를 열 때 적용됩니다.' : (await response.json()).error)
    } catch {
      say('프로필 변경 여부를 확인하지 못했습니다.')
    } finally {
      wait(false)
    }
  }
  async function clear() {
    if (
      !(await askConfirm(
        profileLabels[profile] +
          (profile === 'private' ? '' : ' 공유 프로필 전체') +
          ' 브라우저의 쿠키, 로그인 상태, 사이트 데이터를 모두 지울까요? 이 작업은 되돌릴 수 없습니다.',
      ))
    )
      return
    wait(true)
    try {
      const r = await fetch('/api/browser/' + thread.id + '/clear', {
        method: 'POST',
        headers: { 'X-Orbit-Client': '1', 'X-Orbit-Confirm': thread.id, 'X-Orbit-Profile': profile },
      })
      say(r.ok ? '브라우저 데이터를 지웠습니다.' : (await r.json()).error)
    } catch {
      say('결과를 확인하지 못했습니다.')
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <Choice
        title="브라우저 프로필"
        options={Object.entries(profileLabels)}
        disabled={busy || location.hostname !== '127.0.0.1'}
        value={profile}
        change={changeProfile}
      />
      <Row
        title={profileLabels[profile] + ' 브라우저 데이터'}
        hint={
          note ||
          '이 대화의 브라우저 탭을 닫은 뒤 호스트에서 지울 수 있습니다. 개인 브라우저에는 영향을 주지 않습니다.'
        }
      >
        <button
          className="btn-sm danger-btn"
          disabled={busy || location.hostname !== '127.0.0.1'}
          onClick={clear}
        >
          데이터 지우기
        </button>
      </Row>
    </>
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
  const { state } = useOrbit()
  const { policy, busy, save } = useHost()
  return (
    <>
      <Group
        title="호스트 기본 엔진 및 제어 도구"
        description="새 봇과 대화에 기본으로 적용되며 개별 봇에서 덮어쓸 수 있습니다."
      >
        <div className="settings-card-pad" data-settings-row="">
          <EngineFields
            value={policy}
            change={(next) => void save({ engine: next.engine ?? 'orbit', computer: next.computer ?? 'cua' })}
          />
        </div>
      </Group>

      <Group title="대화 열기 및 창 보호">
        <Segmented
          title="에이전트 열기 방식"
          hint="터미널에서 Claude Code, Codex, Pi 등은 각 CLI를 직접 실행합니다. 채팅 기록은 공유하지 않습니다. Orbit은 같은 대화를 명령줄에서 엽니다."
          value={policy.surface}
          options={surfaces}
          disabled={busy}
          change={(v) => void save({ surface: v as Surface })}
        />
        <details className="settings-card-pad">
          <summary>에이전트별로 선택</summary>
          {engines.options
            .filter(
              (id) => id === 'orbit' || state.tools?.engines?.includes(id) || policy.agentSurfaces?.[id],
            )
            .map((id) => (
              <Choice
                key={id}
                title={engineNames[id]}
                disabled={busy}
                value={policy.agentSurfaces?.[id] ?? ''}
                options={[['', '기본값 · ' + (policy.surface === 'chat' ? '채팅' : '터미널')], ...surfaces]}
                change={(v) => {
                  const agentSurfaces = { ...policy.agentSurfaces }
                  if (v) agentSurfaces[id] = v as Surface
                  else delete agentSurfaces[id]
                  void save({ agentSurfaces })
                }}
              />
            ))}
        </details>
        <Choice
          title="기존 대화 다시 열기"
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
          title="첫 메시지로 대화 이름 짓기"
          hint="이름을 비워 두면 AI가 첫 요청을 요약해 제목을 짓습니다. Orbit은 첫 답변 후 같은 모델을 한 번 더 호출합니다."
          value={policy.autoTitle}
          disabled={busy}
          change={(autoTitle) => void save({ autoTitle })}
        />
        <Check field="restore" title="앱을 시작할 때 최근 대화 열기" />
        <Check
          field="confirmClose"
          title="작업 중인 창이나 터미널 연결을 닫기 전에 확인"
          hint="창을 닫아도 호스트의 작업은 계속됩니다. 결과가 불확실한 작업은 자동 재실행하지 않습니다."
        />
      </Group>

      <Scope topic="sessions" />
    </>
  )
}

export function PiOptions() {
  const { data, problem, reload, busy } = usePi()
  const { policy, save } = useHost()
  const { state, go } = useOrbit()
  const statusDesc =
    state.mode !== 'pi'
      ? 'Pi 호스트에 연결하면 사용 가능한 모델을 선택할 수 있습니다.'
      : problem
        ? '모델 목록을 읽지 못했습니다.'
        : data
          ? !data.models.length
            ? '사용 가능한 모델이 없습니다. Pi 계정에 로그인하거나 호스트의 제공자 설정을 확인하세요.'
            : 'Pi 기본값 · ' + (data.defaultModel || '미지정') + ' · 추론 ' + data.thinking
          : '모델 확인 중…'

  return (
    <>
      <Group
        title="기본 모델"
        description={statusDesc}
        action={
          <button className="btn-sm" disabled={busy || state.mode !== 'pi'} onClick={reload}>
            <RefreshCw className={busy ? 'spin' : ''} />
            목록 새로고침
          </button>
        }
      >
        <ModelChoice value={policy.model} change={(model) => save({ model })} />
        <NavRow
          icon={<BarChart3 />}
          title="토큰과 계정 한도"
          hint="세션별 누적 토큰과 ChatGPT 계정 한도를 자세히 확인합니다."
          onClick={() => go('usage')}
        />
      </Group>
      {state.mode === 'pi' && <PiAccounts reload={reload} />}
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
      <Group title="실행 한도 및 워커 관리">
        <Choice
          title="동시 실행 제한"
          hint="같은 대화 안의 요청은 순서대로 처리하고, 다른 대화끼리만 병렬로 실행합니다."
          value={policy.parallel}
          options={Array.from({ length: maxParallel }, (_, i) => [i + 1, i + 1 + '개'] as const)}
          disabled={busy}
          change={(v) => void save({ parallel: Number(v) })}
        />
        <Choice
          title="위임 깊이"
          hint="완료한 답변에서 같은 프로젝트의 다른 봇에게 후속 작업을 넘깁니다. 각 위임은 승인 후 실행됩니다."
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
        {(state.tools?.platform !== 'win32' || windowsApp) && (
          <Toggle
            title="작업 중 자동 잠자기 방지"
            hint="화면은 꺼질 수 있으며 로컬 Pi 실행 중에만 동작합니다."
            value={policy.awake}
            disabled={busy}
            change={(awake) => void save({ awake })}
          />
        )}
        <Choice
          title="유휴 워커 유지 시간"
          hint="완료된 요청의 대기 프로세스만 정리하며 대화 기록은 보존됩니다."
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
      </Group>

      <Group
        title={'진행 및 대기 중 · ' + running.length}
        action={
          <button className="btn-sm" onClick={() => go('history')}>
            작업 기록
          </button>
        }
      >
        {running.length ? (
          running.map((r) => (
            <Row
              key={r.id}
              title={state.threads.find((t) => t.id === r.thread)?.name ?? '대화'}
              hint={r.title || r.prompt.slice(0, 80)}
            >
              <button className="btn-sm" onClick={() => go('thread', r.thread)}>
                {r.phase === 'approval' ? '승인 대기' : r.phase === 'queued' ? '대기 중' : '실행 중'}
              </button>
            </Row>
          ))
        ) : (
          <div className="settings-card-pad">
            <small>현재 실행 중이거나 대기 중인 작업이 없습니다.</small>
          </div>
        )}
      </Group>
    </>
  )
}

export function Security() {
  const { state } = useOrbit()
  const { policy, save } = useHost()
  return (
    <>
      <Group
        title="호스트 도구 허용 범위"
        description="전체 봇과 프로젝트 대화에 허용할 기본 코딩 도구입니다."
      >
        <Tools value={policy.tools} parent={codingTools} change={(tools) => void save({ tools })} />
      </Group>
      <Scope topic="access" />
      <Group title="앱 제어" description="앱 조작은 매 요청마다 받은함에서 승인합니다.">
        <div className="settings-card-pad">
          <Access />
        </div>
      </Group>
    </>
  )
}

export function AutomationOptions() {
  const { policy, save, busy } = useHost()
  const { state, go, edit } = useOrbit()
  const activeAutos = state.automations.filter((a) => !a.archived)
  return (
    <>
      <Group title="승인 정책">
        <Toggle
          title="모든 자동화 실행 전 승인"
          value={policy.requireApproval}
          disabled={busy}
          change={(requireApproval) => void save({ requireApproval })}
          hint="다음 실행 요청부터 적용됩니다. 끄면 각 자동화의 개별 승인 설정을 따릅니다."
        />
        <NavRow
          icon={<Clock3 />}
          title={'등록된 자동화 · ' + activeAutos.length}
          hint="자동화 일정과 최근 실행 결과를 전체 화면에서 관리합니다."
          onClick={() => go('automation')}
        />
      </Group>

      {activeAutos.length > 0 && (
        <Group title="자동화 목록">
          {activeAutos.map((a) => (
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
              <button className="btn-sm" onClick={() => edit({ kind: 'automation', automation: a })}>
                편집
              </button>
            </Row>
          ))}
        </Group>
      )}
    </>
  )
}
