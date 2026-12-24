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
import { openAs, requestShellTab } from './preferences.ts'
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
  const local = location.hostname === '127.0.0.1' && state.tools?.localShell
  const installed = engines.options.filter(
    (id) =>
      (id === 'orbit' || (state.mode === 'pi' && state.tools?.engines?.includes(id))) &&
      matches(engineNames[id] + ' ' + id),
  )
  const surface = (engine: EngineId) => newAgentSurface(state.policy, owner?.policy, engine)
  async function create(choice: EngineId | 'shell' | 'browser') {
    if (busy) return
    close()
    if (choice === 'shell' && !local) {
      go('settings', 'terminal')
      return
    }
    const from = location.hash
    if (choice === 'shell' || choice === 'browser') {
      const id = current?.id ?? (await execute({ type: 'project.session', project }))
      if (!id || location.hash !== from) return
      if (choice === 'shell') requestShellTab(id)
      go('thread', id, choice)
      return
    }
    const id = await execute({ type: 'project.session', project, engine: choice })
    if (!id || location.hash !== from) return
    if (surface(choice) === 'terminal') go('thread', id, 'terminal')
    else {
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
          <small>{surface(id) === 'terminal' ? '터미널' : '채팅'}</small>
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
          <button className="plain" disabled={busy || !allowed} onClick={() => void create('shell')}>
            <TerminalSquare />
            터미널{!allowed ? <small>셸 차단됨</small> : !local ? <small>설정 필요</small> : null}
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
