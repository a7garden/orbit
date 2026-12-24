import { forThread, engineNames } from '../shared/preferences.ts'
import { useDevice, matches } from './preferences.ts'
import { chatCommands } from '../shared/plugins.ts'
import { navigationCommands } from './navigation.tsx'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Check, ChevronDown, Gauge, RefreshCw, Slash } from 'lucide-react'
import { Dialog, Icon, useOrbit } from './ui.tsx'
import { useWindowTabs } from './workspace.tsx'
import { RoomUsage } from './rooms.tsx'
import type { Thread } from '../shared/model.ts'
import type { PiCatalog } from '../shared/pi.ts'

let cached: PiCatalog | undefined
let loading: Promise<PiCatalog> | undefined
export function usePi() {
  const { state } = useOrbit()
  const [data, set] = useState(cached)
  const [problem, error] = useState(false)
  const [busy, wait] = useState(false)
  async function fetchList(refresh = false) {
    error(false)
    wait(true)
    try {
      if (!loading)
        loading = fetch('/api/pi' + (refresh ? '?refresh=1' : ''), { headers: { 'X-Orbit-Client': '1' } })
          .then(async (r) => {
            if (!r.ok) throw Error()
            return (await r.json()) as PiCatalog
          })
          .finally(() => {
            loading = undefined
          })
      cached = await loading
      set(cached)
    } catch {
      error(true)
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    if (state.mode === 'pi' && !cached) void fetchList()
  }, [state.mode])
  return { data, problem, busy, reload: () => void fetchList(true) }
}

export function ModelDialog({ thread }: { thread: Thread }) {
  const { data, problem, busy, reload } = usePi()
  const { state, edit, execute, busy: saving } = useOrbit()
  const inherited = forThread(state, { ...thread, model: null }).model
  const [query, set] = useState('')
  const options =
    data?.models.filter((m) => (m.key + ' ' + m.name).toLowerCase().includes(query.trim().toLowerCase())) ??
    []
  const save = async (model: string | null) => {
    if (await execute({ type: 'model.pick', id: thread.id, model })) edit(null)
  }
  return (
    <Dialog title="모델 선택">
      <div className="model-filter">
        <input
          data-first
          aria-label="모델 검색"
          type="search"
          placeholder="모델 또는 제공 업체 검색"
          value={query}
          onChange={(e) => set(e.target.value)}
        />
        <Icon label="모델 목록 새로고침" disabled={busy} onClick={reload}>
          <RefreshCw className={busy ? 'spin' : ''} />
        </Icon>
      </div>
      <div className="model-list">
        <button
          className="plain"
          aria-pressed={!thread.model}
          disabled={saving}
          onClick={() => void save(null)}
        >
          <div>
            <b>상위 설정 따르기</b>
            <small>{inherited || data?.defaultModel || 'Pi 기본 모델'}</small>
          </div>
          {!thread.model && <Check />}
        </button>
        {options.map((m) => (
          <button
            key={m.key}
            className="plain"
            aria-pressed={thread.model === m.key}
            disabled={saving}
            onClick={() => void save(m.key)}
          >
            <div>
              <b>{m.name}</b>
              <small>{m.key}</small>
            </div>
            {thread.model === m.key ? (
              <Check />
            ) : (
              m.contextWindow > 0 && <small>{Math.round(m.contextWindow / 1000)}K</small>
            )}
          </button>
        ))}
        {!busy && !options.length && (
          <p>{problem ? 'Pi 모델을 가져오지 못했습니다. 새로고침해 주세요.' : '일치하는 모델이 없습니다.'}</p>
        )}
      </div>
      <small>이 대화의 다음 요청부터 적용됩니다. 제공 업체에 따라 요금과 사용 한도가 다릅니다.</small>
    </Dialog>
  )
}

const date = (time: number) =>
  new Date(time).toLocaleString('ko-KR', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
export function Usage({ thread }: { thread?: Thread }) {
  const { state } = useOrbit()
  const stats = thread && state.usage?.[thread.id]
  const quota = state.quota
  return (
    <div className="usage-box">
      {thread?.kind === 'room' ? (
        <RoomUsage room={thread} />
      ) : (
        thread && (
          <section>
            <h3>{thread.name} · 세션 사용량</h3>
            {stats ? (
              <>
                <small>
                  {stats.model} · {date(stats.at)}
                </small>
                <div className="token-numbers">
                  <div>
                    누적 토큰<b>{stats.total.toLocaleString()}</b>
                  </div>
                  <div>
                    입력<b>{stats.input.toLocaleString()}</b>
                  </div>
                  <div>
                    출력<b>{stats.output.toLocaleString()}</b>
                  </div>
                </div>
                {stats.capacity > 0 && stats.context != null && (
                  <>
                    <div className="meter-label">
                      컨텍스트
                      <span>
                        {stats.context.toLocaleString()} / {stats.capacity.toLocaleString()}
                      </span>
                    </div>
                    <progress value={stats.context} max={stats.capacity} />
                  </>
                )}
                <small>누적 토큰은 캐시를 포함합니다.</small>
              </>
            ) : (
              <p>다음 Pi 응답이 끝나면 이 대화의 토큰 사용량이 표시됩니다.</p>
            )}
          </section>
        )
      )}
      <section>
        <h3>ChatGPT 계정 한도</h3>
        {quota ? (
          <>
            {quota.windows.map((w, i) => (
              <div className="quota" key={i}>
                <div className="meter-label">
                  {w.minutes % 1440 === 0
                    ? w.minutes / 1440 + '일'
                    : w.minutes % 60 === 0
                      ? w.minutes / 60 + '시간'
                      : w.minutes + '분'}
                  <b>
                    {w.resetAt <= Date.now()
                      ? '갱신 확인 필요'
                      : Number((100 - w.used).toFixed(1)) + '% 남음'}
                  </b>
                </div>
                {w.resetAt > Date.now() && <progress max={100} value={100 - w.used} />}
                <small>{date(w.resetAt)} 초기화</small>
              </div>
            ))}
            <small>Pi의 OpenAI Codex 응답 기준 · {date(quota.at)}</small>
          </>
        ) : (
          <p>아직 제공된 한도 정보가 없습니다. Pi가 계정 한도를 전달한 경우에만 표시합니다.</p>
        )}
      </section>
    </div>
  )
}

export function AgentPreferences() {
  const { state, execute, busy } = useOrbit()
  const scheduled = state.runs.filter((r) => r.phase === 'queued' && r.resume_at).length
  return (
    <>
      <section className="settings-group">
        <div className="settings-group-head">
          <div className="settings-group-titles">
            <h2>대화 및 자동 이어가기</h2>
          </div>
        </div>
        <div className="settings-group-card">
          <div className="option-row" data-settings-row="">
            <div className="option-label">
              <div className="option-title-line">
                <b>Intelligence UI</b>
              </div>
              <small>
                답변에 차트, 체크리스트, 선택지를 표시합니다. 선택한 답변은 초안에 들어가며 전송 전에 확인할
                수 있습니다.
              </small>
            </div>
            <div className="option-control">
              <input
                type="checkbox"
                role="switch"
                aria-label="Intelligence UI"
                checked={state.intelligence !== false}
                disabled={busy}
                onChange={(e) => void execute({ type: 'settings.intelligence', enabled: e.target.checked })}
              />
            </div>
          </div>
          <div className="option-row" data-settings-row="">
            <div className="option-label">
              <div className="option-title-line">
                <b>사용 한도 초기화 후 자동으로 이어가기</b>
              </div>
              <small>
                로컬 Pi가 ChatGPT 사용 한도와 재개 시각을 확인하면 같은 세션에서 최대 3번 이어갑니다. 자동화와
                Mac 앱 조작은 제외됩니다.
                {scheduled > 0 ? ' 끄면 대기 중인 ' + scheduled + '건이 취소됩니다.' : ''}
              </small>
            </div>
            <div className="option-control">
              <input
                type="checkbox"
                role="switch"
                aria-label="사용 한도 초기화 후 자동으로 이어가기"
                disabled={busy || state.mode !== 'pi'}
                checked={!!state.autoContinue}
                onChange={(e) => void execute({ type: 'settings.continue', enabled: e.target.checked })}
              />
            </div>
          </div>
        </div>
      </section>
      {state.mode === 'pi' && (
        <section className="settings-group">
          <div className="settings-group-head">
            <div className="settings-group-titles">
              <h2>계정 한도 현황</h2>
            </div>
          </div>
          <div className="settings-group-card">
            <div className="settings-card-pad">
              <Usage />
            </div>
          </div>
        </section>
      )}
    </>
  )
}

type Command = { key: string; title: string; run: () => void }
export function useComposer(thread: Thread, draft: string, replace: (s: string) => void, disabled: boolean) {
  const { state, edit, go, execute, showThreads, sheet } = useOrbit()
  const { newSession } = useWindowTabs()
  const { data } = usePi()
  const engine = thread.kind === 'room' ? 'orbit' : forThread(state, thread).engine
  const pi = state.mode === 'pi' && engine === 'orbit'
  const [index, move] = useState(0)
  const [closed, hide] = useState('')
  const popup = useRef<HTMLDivElement>(null)
  const slash = draft.startsWith('/') && !/\s/.test(draft) && draft !== closed && !disabled
  useEffect(() => {
    if (disabled || sheet || (draft && draft !== '/')) return
    function quick(e: globalThis.KeyboardEvent) {
      if (
        !matches(e, 'quick') ||
        (e.target instanceof Element && e.target.closest('input,[contenteditable],.browser-panel,.xterm'))
      )
        return
      e.preventDefault()
      hide('')
      replace(slash ? '' : '/')
    }
    window.addEventListener('keydown', quick)
    return () => window.removeEventListener('keydown', quick)
  }, [disabled, sheet, draft, slash, replace])
  const query = draft.slice(1).toLowerCase()
  const running =
    state.runs.find(
      (r) => r.thread === thread.id && (r.phase === 'running' || (r.round_id && r.phase === 'starting')),
    ) ?? state.runs.find((r) => r.thread === thread.id && r.phase === 'queued')
  const model = () => edit({ kind: 'model', thread })
  const usage = () => edit({ kind: 'usage', thread })
  const list: Command[] = []
  const add = (key: (typeof chatCommands)[number], title: string, run: () => void) =>
    list.push({ key, title, run })
  add('new', '현재 탭에서 새 세션', () => void newSession(thread.id, thread.project))
  add('room', '새 단체방', () => edit({ kind: 'room' }))
  if (pi) {
    if (thread.kind !== 'room') add('model', '모델 선택', model)
    add('usage', '토큰 사용량과 계정 한도', usage)
  }
  list.push(...navigationCommands({ go, showThreads }, !thread.archived, !!thread.project))
  add('bot', '봇 만들기', () =>
    thread.main
      ? replace('다음 일을 맡을 봇을 제안해 줘: ')
      : edit({ kind: 'staff', project: thread.project ?? undefined }),
  )
  if (thread.kind === 'staff')
    add('automation', '자동화 만들기', () => edit({ kind: 'automation', thread: thread.id }))
  if (running)
    add('stop', running.round_id ? '이번 질문의 답변 중단' : '현재 작업 중단', () => {
      void execute(
        running.round_id
          ? { type: 'room.stop', round: running.round_id }
          : { type: 'run.cancel', id: running.id },
      )
    })
  add('help', '슬래시 명령어 보기', () => replace('/'))
  add('status', '사용량과 현재 설정', () => (pi ? usage() : go('settings')))
  const { templates } = useDevice()
  for (const item of templates)
    list.push({ key: '내:' + item.name, title: item.text.slice(0, 70), run: () => replace(item.text) })
  const reserved = new Set(list.map((c) => c.key))
  if (pi && thread.kind !== 'room')
    for (const c of data?.commands ?? []) {
      if (!reserved.has(c.name))
        list.push({
          key: c.name,
          title: c.description || 'Pi ' + c.source,
          run: () => replace('/' + c.name + ' '),
        })
    }
  const items = list
    .filter((c) => c.key.toLowerCase().includes(query) || c.title.toLowerCase().includes(query))
    .sort((a, b) => Number(b.key === query) - Number(a.key === query))
  const selected = Math.min(index, items.length - 1)
  function choose(c: Command) {
    replace('')
    hide('')
    move(0)
    c.run()
  }
  useEffect(() => {
    move(0)
    if (draft !== closed) hide('')
  }, [draft])
  useEffect(() => {
    if (slash) document.getElementById('slash-choice-' + selected)?.scrollIntoView({ block: 'nearest' })
  }, [selected, slash])
  function keydown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (!slash || e.nativeEvent.isComposing) return false
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      hide(draft)
      return true
    }
    if (!items.length) return false
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      move((selected + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length)
      return true
    }
    if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
      e.preventDefault()
      choose(items[selected])
      return true
    }
    return false
  }
  useEffect(() => {
    if (!slash || !items.length) return
    // The list belongs to the composer, like the mention list. A press anywhere else puts it away.
    const outside = (e: PointerEvent) => {
      if (e.target instanceof Node && popup.current?.closest('.editor')?.contains(e.target)) return
      hide(draft)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [slash, items.length, draft])
  const active = forThread(state, thread).model || data?.defaultModel
  const label =
    data?.models.find((m) => m.key === active)?.name ||
    active?.split('/').slice(1).join('/') ||
    'Pi 기본 모델'
  const stats = state.usage?.[thread.id]
  const percent =
    stats?.capacity && stats.context != null ? Math.round((stats.context / stats.capacity) * 100) : null
  return {
    keydown,
    submit: () => {
      if (slash && items.length) {
        choose(items[selected])
        return true
      }
      return false
    },
    menu: slash && items.length > 0 && (
      <div className="slash-menu" role="listbox" aria-label="슬래시 명령어" ref={popup}>
        {items.map((c, i) => (
          <button
            id={'slash-choice-' + i}
            className="plain"
            role="option"
            aria-selected={selected === i}
            key={c.key}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => choose(c)}
          >
            <b>/{c.key}</b>
            <small className="truncate">{c.title}</small>
          </button>
        ))}
      </div>
    ),
    controls: (
      <>
        {!draft && (
          <button
            type="button"
            className="plain slash-pill"
            aria-label="슬래시 명령어"
            onClick={() => replace('/')}
          >
            <Slash />
            <span>명령</span>
          </button>
        )}
        {engine !== 'orbit' && <span className="model-pick">{engineNames[engine]}</span>}
        {pi && (
          <>
            {thread.kind !== 'room' && (
              <button
                className="plain model-pick"
                onClick={model}
                title={active || 'Pi 기본 모델'}
                aria-label={'모델 선택 · ' + label}
              >
                <span className="truncate">{label}</span>
                <ChevronDown />
              </button>
            )}
            <button
              className="plain usage-pick"
              aria-label="사용량과 한도"
              title="사용량과 한도"
              onClick={usage}
            >
              <Gauge />
              {percent !== null && <span>{percent}%</span>}
            </button>
          </>
        )}
      </>
    ),
  }
}
