import { Dropdown } from '../../web/dropdown.tsx'
import type { WebFacet } from '../../web/host.ts'
import { useState } from 'react'
import { useOrbit } from '../../web/ui.tsx'
import { phaseLabels, type Phase, type PageContent } from '../../shared/model.ts'
function PromptPage({ page }: { page: PageContent }) {
  const { state, execute, go, busy, edit } = useOrbit()
  const threads = state.threads.filter(
    (t) => t.project === page.project && t.kind === 'project' && !t.paused && !t.archived,
  )
  const [thread, choose] = useState('')
  const [input, set] = useState('')
  return (
    <section>
      <p className="copy">{page.definition.kind === 'prompt' && page.definition.instructions}</p>
      {!threads.length ? (
        <button onClick={() => edit({ kind: 'session', project: page.project })}>프로젝트 대화 만들기</button>
      ) : (
        <form
          className="page-create"
          onSubmit={async (e) => {
            e.preventDefault()
            if (
              await execute({
                type: 'app.run',
                app: page.app,
                project: page.project,
                action: page.action,
                thread,
                input,
                request: crypto.randomUUID(),
              })
            )
              go('thread', thread)
          }}
        >
          <Dropdown aria-label="요청할 대화" value={thread} onChange={(e) => choose(e.target.value)} required>
            <option value="">대화 선택</option>
            {threads.map((t) => (
              <option value={t.id} key={t.id}>
                {t.name}
              </option>
            ))}
          </Dropdown>
          <input
            aria-label="추가 요청"
            placeholder="추가 요청 (선택)"
            value={input}
            onChange={(e) => set(e.target.value)}
            maxLength={5000}
          />
          <button className="primary" disabled={!thread || busy}>
            대화로 보내기
          </button>
        </form>
      )}
    </section>
  )
}

function Listing({ page }: { page: PageContent }) {
  const { go } = useOrbit()
  const data = page.items as { id: string; name: string; title?: string; phase?: Phase; thread?: string }[]
  if (!data.length) return <p className="hint">아직 표시할 항목이 없습니다.</p>
  return (
    <section>
      {data.map((row) => (
        <button className="link-row" key={row.id} onClick={() => go('thread', row.thread ?? row.id)}>
          <span className="truncate">{row.title || row.name}</span>
          {row.phase && <small>{phaseLabels[row.phase]}</small>}
        </button>
      ))}
    </section>
  )
}

export default { kind: { prompt: PromptPage, threads: Listing, runs: Listing } } satisfies WebFacet
