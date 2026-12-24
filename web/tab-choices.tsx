import { Bot, Globe, Plus, Settings2, TerminalSquare } from 'lucide-react'
import type { Thread } from '../shared/model.ts'
import type { ToolTab } from '../shared/layout.ts'
import { engines, engineNames, type EngineId } from '../shared/preferences.ts'
import { openAs, requestTerminal } from './preferences.ts'
import { useOrbit } from './ui.tsx'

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
  const installed = engines.options.filter(
    (id) => id === 'orbit' || (state.mode === 'pi' && state.tools?.engines?.includes(id)),
  )
  async function create(tool?: ToolTab, engine?: EngineId) {
    if (busy) return
    close()
    // Tools belong to a conversation, never to an arbitrary host path or another bot's profile.
    if (tool && conversation?.kind === 'project') {
      if (tool === 'terminal') requestTerminal(conversation.id)
      go('thread', conversation.id, tool)
      return
    }
    const from = location.hash
    const id = await execute({ type: 'project.session', project, engine })
    if (!id || location.hash !== from) return
    if (tool === 'terminal') requestTerminal(id)
    if (!tool) openAs(id, 'chat')
    go('thread', id, tool)
  }
  return (
    <>
      {matches('새 프로젝트 대화') && (
        <button
          className="plain"
          onClick={() => {
            close()
            edit({ kind: 'session', project })
          }}
        >
          <Plus />새 프로젝트 대화
        </button>
      )}
      {installed
        .filter((id) => matches(engineNames[id] + ' ' + id))
        .map((id) => (
          <button key={id} disabled={busy} className="plain" onClick={() => void create(undefined, id)}>
            <Bot />
            {engineNames[id]}
          </button>
        ))}
      <div className="ws-tools">
        {matches('터미널 terminal') && (
          <button className="plain" disabled={busy} onClick={() => void create('terminal')}>
            <TerminalSquare />
            터미널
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
      {matches('이름과 열기 방식 지정') && (
        <button
          className="plain"
          onClick={() => {
            close()
            edit({ kind: 'session', project, configure: true })
          }}
        >
          이름과 열기 방식 지정…
        </button>
      )}
    </>
  )
}
