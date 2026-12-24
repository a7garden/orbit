import { Dropdown } from '../../web/dropdown.tsx'
import { useState } from 'react'
import { triggers, rule, type Topic, type ProjectEvent, type Subscription } from '../../shared/events.ts'
import type { ProjectApp } from '../../shared/model.ts'
import { useOrbit, Time } from '../../web/ui.tsx'
import { useResource } from '../../web/resource.ts'
import './events.css'

const outcome: Record<string, string> = {
  blocked: '조건 또는 연결 확인 필요',
  approval: '승인 대기',
  pending: '진행 중인 요청에 합침',
  queued: '대기 중',
  running: '실행 중',
  done: '완료',
  failed: '실패',
  cancelled: '취소',
  rejected: '반려',
}
const labels: Record<string, string> = {
  ...triggers,
  'project.pageAccess': '작업 페이지 권한',
  'project.tools': '코딩 도구',
  'plugin.access': '패키지 권한',
  'rule.add': '규칙 추가',
  'rule.remove': '규칙 삭제',
  'rule.toggle': '규칙 상태',
  'run.review': '작업 승인 처리',
  'run.rejected': '작업 반려',
  'run.cancelled': '작업 취소',
  'run.uncertain': '결과 미확인',
  'agent.created': '외부 작업 위임',
  'agent.running': '외부 에이전트 시작',
  'agent.cancelled': '외부 에이전트 취소',
}
function RuleForm({ project, close }: { project: string; close: () => void }) {
  const { state, busy, execute } = useOrbit()
  const [topic, select] = useState<Topic>('page.changed')
  const [source, choose] = useState('')
  const [target, append] = useState('')
  const [kind, set] = useState('bot')
  const [error, warn] = useState('')
  const [approval, protect] = useState(true)
  const bots = state.threads.filter(
    (t) => t.kind === 'staff' && t.project === project && !t.archived && !t.paused,
  )
  const pages = (state.pages ?? []).filter((p) => p.project === project)
  const apps = useResource<ProjectApp[]>('apps?' + new URLSearchParams({ project }), state)?.data
  const catalog = useResource<import('../studio/contract.ts').Library>(
    'studio?' + new URLSearchParams({ project }),
    state.studioRevision,
  )?.data
  const workers = catalog?.workers.filter((w) => w.page !== source) ?? []
  const records = pages.filter(
    (p) =>
      p.id !== source &&
      apps?.some((a) => a.id === p.app && a.actions.some((f) => f.id === p.action && f.kind === 'records')),
  )
  const dest = records.find((p) => p.id === target) ?? records[0]
  const def = apps?.find((a) => a.id === dest?.app)?.actions.find((f) => f.id === dest?.action)
  const item = topic === 'page.changed'
  const page = topic.startsWith('page.')
  return (
    <form
      className="event-form"
      onSubmit={async (e) => {
        e.preventDefault()
        warn('')
        const values = new FormData(e.currentTarget)
        const get = (k: string) => String(values.get(k) ?? '').trim()
        try {
          const parsed = rule.safeParse({
            name: get('name'),
            topic,
            page: (page && source) || undefined,
            operation: (item && get('operation')) || undefined,
            when: item && get('when') ? JSON.parse(get('when')) : undefined,
            effect:
              kind === 'bot'
                ? { type: 'bot', thread: get('thread'), prompt: get('prompt'), approval }
                : kind === 'plugin'
                  ? { type: 'plugin', ...JSON.parse(get('worker')) }
                  : {
                      type: 'append',
                      page: dest?.id,
                      values: JSON.parse(get('values')),
                      copy: source && item && get('copy') ? JSON.parse(get('copy')) : undefined,
                    },
          })
          if (!parsed.success) {
            warn('규칙 이름, 조건, 필드 형식을 확인하세요.')
            return
          }
          if (await execute({ type: 'rule.add', project, request: crypto.randomUUID(), rule: parsed.data }))
            close()
        } catch {
          warn('조건과 필드 값에는 JSON 객체를 입력하세요.')
        }
      }}
    >
      <label>
        규칙 이름
        <input name="name" required maxLength={64} placeholder="어떤 작업을 이어서 할까요?" />
      </label>
      <label>
        시작 조건
        <Dropdown
          value={topic}
          onChange={(e) => {
            select(e.target.value as Topic)
            choose('')
          }}
        >
          {Object.entries(triggers).map(([key, label]) => (
            <option value={key} key={key}>
              {label}
            </option>
          ))}
        </Dropdown>
      </label>
      {page && (
        <label>
          원본 페이지
          <Dropdown value={source} onChange={(e) => choose(e.target.value)}>
            <option value="">프로젝트 전체</option>
            {pages.map((p) => (
              <option value={p.id} key={p.id}>
                {p.name}
              </option>
            ))}
          </Dropdown>
        </label>
      )}
      {item && (
        <details>
          <summary>항목 조건 추가</summary>
          <label>
            작업 ID
            <input name="operation" placeholder="add, update 또는 빠른 작업 ID 하나" />
          </label>
          <label>
            필드 조건 (JSON)
            <input name="when" placeholder={'{"field":"done","equals":true}'} />
          </label>
        </details>
      )}
      <label>
        후속 작업
        <Dropdown value={kind} onChange={(e) => set(e.target.value)}>
          <option value="bot">봇에 요청</option>
          <option value="append">다른 페이지에 항목 추가</option>
          <option value="plugin">앱 서버 작업 실행</option>
        </Dropdown>
      </label>
      {kind === 'plugin' ? (
        <label>
          앱 자동화
          <Dropdown name="worker" required>
            {!workers.length && <option value="">자동화 작업이 있는 앱을 먼저 설치하세요</option>}
            {workers.map(({ page, release, method, description }) => (
              <option key={page + method} value={JSON.stringify({ page, release, method })}>
                {pages.find((p) => p.id === page)?.name} · {description}
              </option>
            ))}
          </Dropdown>
          <small>이벤트 정보만 전송합니다. 앱 버전이 바뀌면 다시 연결해야 합니다.</small>
        </label>
      ) : kind === 'bot' ? (
        <>
          <label>
            담당 봇
            <Dropdown name="thread" required>
              {!bots.length && <option value="">프로젝트 봇이 필요합니다</option>}
              {bots.map((b) => (
                <option value={b.id} key={b.id}>
                  {b.name}
                </option>
              ))}
            </Dropdown>
          </label>
          <label>
            봇에게 보낼 요청
            <textarea name="prompt" required maxLength={4000} rows={3} />
          </label>
          <label className="check">
            <input type="checkbox" checked={approval} onChange={(e) => protect(e.target.checked)} />
            실행 전 승인받기
          </label>
          <p className="hint">
            새 세션에 지침과 이벤트 식별자만 보냅니다. 메시지 본문과 코딩·페이지 도구는 전달하지 않습니다.{' '}
            {!approval ? '조건에 맞을 때마다 모델 사용료가 발생할 수 있습니다.' : ''}
          </p>
        </>
      ) : (
        <>
          <label>
            대상 페이지
            <Dropdown value={dest?.id ?? ''} onChange={(e) => append(e.target.value)} required>
              {!records.length && <option value="">다른 플러그인 페이지가 필요합니다</option>}
              {records.map((p) => (
                <option value={p.id} key={p.id}>
                  {p.name}
                </option>
              ))}
            </Dropdown>
          </label>
          {def?.kind === 'records' && (
            <p className="hint">대상 필드: {def.fields.map((f) => f.key + ' (' + f.type + ')').join(', ')}</p>
          )}
          <label>
            고정 값 (JSON)
            <textarea name="values" rows={2} defaultValue="{}" required />
          </label>
          {source && item && (
            <label>
              대상 키와 원본 키 연결 (JSON)
              <input name="copy" placeholder={'{"title":"title"}'} />
            </label>
          )}
          <p className="hint">
            규칙을 추가하면 다음 이벤트부터 승인 없이 기록합니다. 후속 변경은 다른 규칙을 실행하지 않습니다.
          </p>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <button type="button" onClick={close}>
          취소
        </button>
        <button disabled={busy} className="primary">
          규칙 추가
        </button>
      </div>
    </form>
  )
}
export function ProjectActivity({ project }: { project: string }) {
  const { state, execute, busy } = useOrbit()
  const [opened, expand] = useState(false)
  const [creating, show] = useState(false)
  const [before, cursor] = useState<number>()
  const query = new URLSearchParams({ project })
  const rules = useResource<Subscription[]>(opened ? 'rules?' + query : undefined, state)
  if (before) query.set('before', String(before))
  const log = useResource<{ events: ProjectEvent[]; next: number | null }>(
    opened ? 'audit?' + query : undefined,
    state,
  )
  return (
    <section className="operational">
      <details onToggle={(e) => expand(e.currentTarget.open)}>
        <summary>이벤트 규칙과 변경 이력</summary>
        {opened && (
          <>
            {rules?.failed || log?.failed ? <p role="alert">규칙과 이력을 불러오지 못했습니다.</p> : null}
            {rules?.data?.map(({ id, rule, enabled, revision, last, at }) => (
              <div key={id} className="event-entry">
                <div>
                  <b>{rule.name}</b>
                  <small>
                    {triggers[rule.topic]} →{' '}
                    {rule.effect.type === 'bot'
                      ? (state.threads.find((t) => rule.effect.type === 'bot' && t.id === rule.effect.thread)
                          ?.name ?? '봇')
                      : (state.pages?.find((p) => rule.effect.type !== 'bot' && p.id === rule.effect.page)
                          ?.name ?? '페이지')}{' '}
                    · {enabled ? '사용 중' : '중지됨'}
                  </small>
                  {last && at && (
                    <small>
                      {outcome[last] ?? last} · <Time at={at} />
                    </small>
                  )}
                  <details>
                    <summary>규칙 내용</summary>
                    <pre className="copy">{JSON.stringify(rule, null, 2)}</pre>
                  </details>
                </div>
                <button
                  disabled={busy}
                  onClick={() => execute({ type: 'rule.toggle', id, revision, project, enabled: !enabled })}
                >
                  {enabled ? '중지' : '재개'}
                </button>
                {!enabled && (
                  <button
                    disabled={busy}
                    onClick={() => execute({ type: 'rule.remove', id, revision, project })}
                  >
                    삭제
                  </button>
                )}
              </div>
            ))}
            {creating ? (
              <RuleForm project={project} close={() => show(false)} />
            ) : (
              <button onClick={() => show(true)}>새 이벤트 규칙</button>
            )}
            <h3>변경 이력</h3>
            {log?.data?.events.map((e) => (
              <div key={e.seq} className="event-entry">
                <div>
                  <b>
                    {labels[e.topic] ??
                      (e.topic.startsWith('rule.')
                        ? '규칙 · ' + (outcome[e.topic.slice(5)] ?? e.topic)
                        : e.topic)}
                  </b>
                  <small>
                    {[
                      e.actor,
                      e.app,
                      e.operation,
                      state.pages?.find((p) => p.id === e.subject)?.name ?? e.subject.slice(0, 12),
                      e.cause ? '원인 #' + e.cause : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </div>
                <Time at={e.at} />
              </div>
            ))}
            {log?.data && !log.data.events.length && <p className="hint">아직 기록된 변경이 없습니다.</p>}
            {log?.data?.next && <button onClick={() => cursor(log.data!.next!)}>이전 변경</button>}
            {before && <button onClick={() => cursor(undefined)}>최신 변경</button>}
          </>
        )}
      </details>
    </section>
  )
}
