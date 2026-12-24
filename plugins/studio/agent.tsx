import { useState } from 'react'
import { Dialog, useOrbit } from '../../web/ui.tsx'
import { Dropdown } from '../../web/dropdown.tsx'

export type Question = { prompt: string; done: (ok: boolean, value?: string) => void }

// The app supplies only text. The host, never the iframe, picks the project,
// recipient, request ID, and whether a particular response can be released.
export function AgentExchange({ project, question }: { project: string; question: Question }) {
  const { state, execute, busy, edit, sheet, error } = useOrbit()
  const [open, show] = useState(false)
  const [text, write] = useState(question.prompt)
  const [thread, choose] = useState('')
  const [request, sent] = useState('')
  const candidates = state.threads.filter(
    (t) => t.project === project && !t.paused && !t.archived && t.kind !== 'room',
  )
  const run = state.runs.find((r) => r.id === request)
  const answer = run?.phase === 'done' && typeof run.result === 'string' ? run.result : undefined
  const ended = run && ['failed', 'cancelled', 'rejected', 'uncertain'].includes(run.phase)
  const deny = () => question.done(false)
  return (
    <div className="app-exchange">
      <button className="primary" onClick={() => show(true)}>
        {request ? '답변 확인' : '에이전트 요청 검토'}
      </button>
      {!request && <button onClick={deny}>거절</button>}
      {open && !sheet && (
        <Dialog title={request ? '앱에 전달할 답변' : '에이전트에게 보내기'} close={deny}>
          {!request ? (
            <>
              <p className="hint">
                앱이 작성한 요청입니다. 선택한 대화에 기록되며 해당 에이전트의 도구 권한으로 실행됩니다.
                답변은 확인 후 따로 전달합니다.
              </p>
              <textarea
                aria-label="앱의 요청 내용"
                rows={7}
                maxLength={8000}
                value={text}
                onChange={(e) => write(e.target.value)}
              />
              <Dropdown aria-label="요청을 보낼 대화" value={thread} onChange={(e) => choose(e.target.value)}>
                <option value="">새 프로젝트 대화</option>
                {candidates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Dropdown>
              <button
                disabled={busy || !text.trim() || state.mode === 'offline'}
                onClick={async () => {
                  const to = thread || (await execute({ type: 'project.session', project, name: '앱 요청' }))
                  if (!to) return
                  const id = crypto.randomUUID()
                  if (await execute({ type: 'message.send', request: id, thread: to, prompt: text.trim() }))
                    sent(id)
                }}
              >
                대화로 보내기
              </button>
            </>
          ) : answer !== undefined ? (
            <>
              <pre className="copy">{answer}</pre>
              <p className="hint">
                연결을 허용한 외부 서비스에도 답변이 노출될 수 있습니다. 민감한 내용은 전달하지 마세요.
              </p>
              <button className="primary" onClick={() => question.done(true, answer)}>
                이 답변을 앱에 전달
              </button>
            </>
          ) : (
            <>
              <p role="status">
                {ended
                  ? '답변을 받지 못했습니다.'
                  : run?.phase === 'approval'
                    ? '대화에서 승인을 기다립니다.'
                    : '답변 기다리는 중…'}
              </p>
              {run && <button onClick={() => edit({ kind: 'run', id: run.id })}>작업 보기</button>}
              {!ended && <button onClick={() => show(false)}>기다리는 동안 앱 보기</button>}
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <button onClick={deny}>{request ? '앱에 전달하지 않기' : '취소'}</button>
        </Dialog>
      )}
    </div>
  )
}
