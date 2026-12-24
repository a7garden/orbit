import { Dropdown } from '../../web/dropdown.tsx'
import { useState, useRef } from 'react'
import { jobLabels, providers, type AgentJob, type Provider } from '../../shared/agents.ts'
import { useResource } from '../../web/resource.ts'
import { Time, useOrbit } from '../../web/ui.tsx'

function quote(value: string) {
  return "'" + value.replaceAll("'", "'\\''") + "'"
}
function ready(job: AgentJob) {
  const port =
    ['127.0.0.1', 'localhost'].includes(location.hostname) && location.port
      ? ' --port ' + Number(location.port)
      : ''
  return `orbit${port} agent work ${quote(job.project)} ${job.id} --approve ${job.revision}`
}
function Job({ job, follow }: { job: AgentJob; follow: (job: AgentJob, resume: boolean) => void }) {
  const { state, execute, busy } = useOrbit()
  const [open, expand] = useState(false)
  const [thread, pick] = useState('')
  const { id, revision, project, phase } = job
  const review = useResource<{ snapshot?: unknown; previous?: string }>(
    open && phase === 'queued'
      ? 'agent-jobs/' + id + '?' + new URLSearchParams({ project, brief: '1' })
      : undefined,
    revision,
  )
  const recipients = state.threads.filter(
    (t) => t.project === project && t.kind !== 'room' && !t.archived && !t.paused,
  )
  const candidate = recipients.find((t) => t.id === thread) ?? recipients[0]
  return (
    <details className="job" onToggle={(e) => expand(e.currentTarget.open)}>
      <summary>
        <strong>{job.agent}</strong> · {jobLabels[phase]} · <Time at={job.created} />
        <span className="truncate">{job.prompt}</span>
      </summary>
      {open && (
        <>
          <pre className="copy">{job.prompt}</pre>
          {job.session && <small>세션 {job.session}</small>}
          {!!job.interactive && (
            <p className="hint">대화형 터미널의 입력과 출력은 Orbit에 저장하지 않습니다.</p>
          )}
          {phase === 'queued' && !job.interactive && (
            <>
              {review?.failed && (
                <p role="alert">
                  공유한 페이지나 권한이 변경되었습니다. 대기 중인 작업을 취소하고 다시 요청하세요.
                </p>
              )}
              {review?.data && (
                <>
                  {review.data.snapshot != null && (
                    <details>
                      <summary>공유할 페이지 데이터</summary>
                      <pre className="copy">{JSON.stringify(review.data.snapshot, null, 2)}</pre>
                    </details>
                  )}
                  {review.data.previous && (
                    <details>
                      <summary>전달할 결과</summary>
                      <pre className="copy">{review.data.previous}</pre>
                    </details>
                  )}
                  {state.mode !== 'preview' ? (
                    <>
                      <p className="hint">
                        요청과 공유 범위를 확인한 뒤 호스트 Mac 터미널에서 실행하세요. 로컬 CLI 계정에 비용이
                        발생할 수 있습니다.
                      </p>
                      <pre className="copy">{ready(job)}</pre>
                    </>
                  ) : (
                    <p>미리보기에서는 외부 실행을 차단합니다.</p>
                  )}
                </>
              )}
            </>
          )}
          {job.result && (
            <>
              <pre className="copy">{job.result}</pre>
              <div className="agent-actions">
                {job.session && <button onClick={() => follow(job, true)}>이어서 요청</button>}
                <button onClick={() => follow(job, false)}>다른 에이전트에 전달</button>
              </div>
              {candidate && (
                <div className="agent-actions">
                  <Dropdown
                    aria-label="내부 검토 담당"
                    value={candidate.id}
                    onChange={(e) => pick(e.target.value)}
                  >
                    {recipients.map((t) => (
                      <option value={t.id} key={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </Dropdown>
                  <button
                    disabled={busy}
                    onClick={() =>
                      execute({
                        type: 'agent.forward',
                        project,
                        id,
                        revision,
                        thread: candidate.id,
                        request: crypto.randomUUID(),
                      })
                    }
                  >
                    봇 검토 승인 요청
                  </button>
                </div>
              )}
            </>
          )}
          {phase === 'failed' && (
            <p role="status">종료 코드 {job.code}. 외부 CLI 설치와 로그인 또는 응답 형식을 확인하세요.</p>
          )}
          {phase === 'uncertain' && (
            <p role="status">
              호스트와의 연결이 끊겼습니다. 다시 실행하기 전에 터미널에서 종료 여부를 확인하세요.
            </p>
          )}
          {['queued', 'running'].includes(phase) && (
            <button disabled={busy} onClick={() => execute({ type: 'agent.cancel', project, id, revision })}>
              {phase === 'queued' ? '대기 취소' : '중단 요청'}
            </button>
          )}
          {phase === 'stopping' && (
            <>
              <p className="hint">
                터미널 프로세스가 끝나지 않았다면 직접 확인하세요. 추적 해제는 강제 종료가 아닙니다.
              </p>
              <button
                disabled={busy}
                onClick={() => execute({ type: 'agent.detach', project, id, revision })}
              >
                추적 해제
              </button>
            </>
          )}
        </>
      )}
    </details>
  )
}
export function ProjectAgents({ project }: { project: string }) {
  const { state, execute, busy } = useOrbit()
  const [open, expand] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  const [agent, select] = useState<Provider>('codex')
  const [prompt, set] = useState('')
  const [page, share] = useState('')
  const [before, cursor] = useState('')
  const [followup, follow] = useState<{ id: string; resume: boolean; provider: Provider }>()
  const pages = state.pages?.filter((p) => p.project === project) ?? []
  const target = pages.find((p) => p.id === page)
  const query = new URLSearchParams({ project, ...(before ? { before } : {}) })
  const jobs = useResource<{ jobs: AgentJob[]; next: string | null }>(
    open ? 'agent-jobs?' + query : undefined,
    state,
  )
  return (
    <section className="operational">
      <details onToggle={(e) => expand(e.currentTarget.open)}>
        <summary>외부 에이전트</summary>
        {open && (
          <>
            <p className="hint">
              검토 요청은 대기열에만 추가됩니다. 터미널에서 직접 시작해야 외부 CLI가 프로젝트를 읽습니다.
              프로젝트 밖의 파일 접근까지 차단하는 샌드박스는 아닙니다.
            </p>
            <form
              ref={form}
              className="event-form"
              onSubmit={async (e) => {
                e.preventDefault()
                if (
                  await execute({
                    type: 'agent.delegate',
                    project,
                    agent,
                    prompt,
                    request: crypto.randomUUID(),
                    page: target?.id,
                    pageRevision: target?.revision,
                    resume: followup?.resume ? followup.id : undefined,
                    source: followup && !followup.resume ? followup.id : undefined,
                  })
                ) {
                  set('')
                  share('')
                  follow(undefined)
                  cursor('')
                }
              }}
            >
              {followup && (
                <div className="agent-actions">
                  <span>
                    {followup.provider} · {followup.id.slice(0, 8)}{' '}
                    {followup.resume ? '세션에 이어서' : '결과 전달'}
                  </span>
                  <button type="button" onClick={() => follow(undefined)}>
                    연결 해제
                  </button>
                </div>
              )}
              <label>
                에이전트
                <Dropdown
                  value={agent}
                  disabled={followup?.resume}
                  onChange={(e) => select(e.target.value as Provider)}
                >
                  {providers.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </Dropdown>
              </label>
              <label>
                공유할 페이지
                <Dropdown value={page} onChange={(e) => share(e.target.value)}>
                  <option value="">없음</option>
                  {pages.map((p) => (
                    <option value={p.id} key={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Dropdown>
              </label>
              <label>
                검토 요청
                <textarea
                  rows={3}
                  required
                  maxLength={12000}
                  value={prompt}
                  onChange={(e) => set(e.target.value)}
                />
              </label>
              <div className="actions">
                <button className="primary" disabled={!prompt.trim() || busy || (!!page && !target)}>
                  대기열에 추가
                </button>
              </div>
            </form>
            {jobs?.failed && <p role="alert">외부 작업을 불러오지 못했습니다.</p>}
            {jobs?.data?.jobs.map((job) => (
              <Job
                key={job.id}
                job={job}
                follow={(task, resume) => {
                  follow({ id: task.id, resume, provider: task.agent })
                  select(resume ? task.agent : providers.find((a) => a !== task.agent)!)
                  form.current?.scrollIntoView({ block: 'nearest' })
                }}
              />
            ))}
            {jobs?.data?.next && <button onClick={() => cursor(jobs.data!.next!)}>이전 작업</button>}
            {before && <button onClick={() => cursor('')}>최근 작업</button>}
          </>
        )}
      </details>
    </section>
  )
}
