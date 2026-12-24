import { Globe, Settings2, SquarePen, TerminalSquare } from 'lucide-react'
import type { Thread } from '../shared/model.ts'
import {
  defaults,
  engines,
  engineNames,
  forThread,
  newAgentSurface,
  resolvePolicy,
  type EngineId,
} from '../shared/preferences.ts'
import { openAs, requestShellTab, requestTerminal } from './preferences.ts'
import { askConfirm } from './confirm.ts'
import { setShellAccess } from './terminal-settings.tsx'
import { useOrbit } from './ui.tsx'

// Provider SVGs: @lobehub/icons-static-svg 1.107.0 (public/agents/LICENSE).
const marks: Record<EngineId, string> = {
  orbit: '/axis.svg',
  pi: 'pi',
  claude: 'claude-color',
  codex: 'codex-color',
  cursor: 'cursor',
  opencode: 'opencode',
  gemini: 'gemini-color',
}
export function AgentMark({ engine }: { engine: EngineId }) {
  const mark = marks[engine]
  if (engine === 'orbit' || mark.endsWith('-color'))
    return <img className="agent-mark" alt="" src={engine === 'orbit' ? mark : '/agents/' + mark + '.svg'} />
  return (
    <span
      aria-hidden
      className="agent-mark"
      style={{
        mask: 'url(/agents/' + mark + '.svg) center / contain no-repeat',
        backgroundColor: 'currentColor',
      }}
    />
  )
}

export function TabChoices({
  project,
  conversation,
  query,
  close,
}: {
  project: string
  conversation?: Thread
  query: string
  close: () => void
}) {
  const { state, execute, busy, go, edit } = useOrbit()
  const matches = (text: string) => text.toLowerCase().includes(query.trim().toLowerCase())
  const owner = state.projects.find((p) => p.id === project)
  const current =
    conversation?.kind === 'project' && conversation.project === project ? conversation : undefined
  const policy = current
    ? forThread(state, current)
    : resolvePolicy(state.policy ?? defaults, owner?.policy, undefined, owner?.codingTools)
  const allowed = policy.tools.includes('bash')
  const blocked = !allowed
    ? '셸 차단됨'
    : state.mode === 'preview'
      ? '미리보기 불가'
      : location.hostname !== '127.0.0.1' || !(state.tools?.localShell || state.tools?.canEnableShell)
        ? '로컬 전용'
        : ''
  const installed = engines.options.filter(
    (id) =>
      (id === 'orbit' || (state.mode === 'pi' && state.tools?.engines?.includes(id))) &&
      matches(engineNames[id] + ' ' + id),
  )
  const surface = (engine: EngineId) => newAgentSurface(state.policy, owner?.policy, engine)
  async function create(choice: EngineId | 'shell' | 'browser') {
    if (busy) return
    close()
    const from = location.hash
    if (choice === 'shell' && !state.tools?.localShell) {
      if (
        blocked ||
        !(await askConfirm(
          '이 컴퓨터에서 로컬 셸을 허용하고 프로젝트 폴더에서 열까요? 셸 프로필과 프로젝트 시작 훅이 실행될 수 있고, 입력한 명령은 봇 승인 없이 실행됩니다. 이 호스트의 허용은 설정 → 터미널 → 로컬 셸에서 끌 때까지 유지됩니다.',
          '허용하고 열기',
        ))
      )
        return
      try {
        await setShellAccess('on')
      } catch {
        if (
          location.hash === from &&
          (await askConfirm(
            '로컬 셸을 허용하지 못했습니다. 이 컴퓨터에서 Orbit에 직접 연결했는지 확인하세요. 설정에서 로컬 셸 권한을 확인할까요?',
            '터미널 설정 열기',
          ))
        )
          go('settings', 'terminal')
        return
      }
      if (location.hash !== from) return
    }
    if (choice === 'shell' || choice === 'browser') {
      const id = current?.id ?? (await execute({ type: 'project.session', project }))
      if (!id || location.hash !== from) return
      if (choice === 'shell') requestShellTab(id)
      go('thread', id, choice)
      return
    }
    const id = await execute({ type: 'project.session', project, engine: choice })
    if (!id || location.hash !== from) return
    if (surface(choice) === 'terminal') {
      requestTerminal(id, true)
      go('thread', id, 'terminal')
    } else {
      openAs(id, 'chat')
      go('thread', id)
    }
  }
  return (
    <>
      {installed.length > 0 && <div className="ws-section">에이전트</div>}
      {installed.map((id) => (
        <button key={id} disabled={busy} className="plain" onClick={() => void create(id)}>
          <AgentMark engine={id} />
          {engineNames[id]}
          <small>
            {surface(id) === 'terminal' ? (id === 'orbit' ? '대화 터미널' : '터미널') : '채팅'}
          </small>
        </button>
      ))}
      {matches('새 프로젝트 대화 이름과 열기 방식 지정') && (
        <button
          className="plain"
          onClick={() => {
            close()
            edit({ kind: 'session', project, configure: true })
          }}
        >
          <SquarePen />
          이름과 열기 방식 지정…
        </button>
      )}
      <div className="ws-tools">
        {matches('터미널 terminal shell 셸') && (
          <button className="plain" disabled={busy || !!blocked} onClick={() => void create('shell')}>
            <TerminalSquare />
            터미널
            {blocked ? <small>{blocked}</small> : !state.tools?.localShell ? <small>셸 허용…</small> : null}
          </button>
        )}
        {matches('브라우저 browser') && (
          <button className="plain" disabled={busy} onClick={() => void create('browser')}>
            <Globe />
            브라우저
          </button>
        )}
      </div>
      {matches('에이전트 설정') && (
        <button
          className="plain"
          onClick={() => {
            close()
            go('settings', 'sessions')
          }}
        >
          <Settings2 />
          에이전트 설정…
        </button>
      )}
    </>
  )
}
