import { forThread, engineNames } from '../shared/preferences.ts'
import { useDevice, matches } from './preferences.ts'
import { chatCommands } from '../shared/plugins.ts'
import { navigationCommands } from './navigation.tsx'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { preference } from './device.tsx'
import { Check, ChevronDown, Gauge, RefreshCw, Search, Star } from 'lucide-react'
import { Dialog, Icon, useOrbit } from './ui.tsx'
import { useWindowTabs } from './workspace.tsx'
import { RoomUsage } from './rooms.tsx'
import type { Thread } from '../shared/model.ts'
import { modelContext, thinkingName, type PiCatalog, type Thinking } from '../shared/pi.ts'

const catalogChange = new EventTarget()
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
      catalogChange.dispatchEvent(new Event('change'))
    } catch {
      error(true)
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    const update = () => set(cached)
    catalogChange.addEventListener('change', update)
    if (state.mode !== 'offline' && !cached) void fetchList()
    else update()
    return () => catalogChange.removeEventListener('change', update)
  }, [state.mode])
  return { data, problem, busy, reload: () => void fetchList(true) }
}

function ThinkingSlider({
  current,
  change,
}: {
  current: ReturnType<typeof modelContext>
  change: (thinking: Thinking | null) => void
}) {
  const { busy } = useOrbit()
  const { levels, level, selected } = current
  if (levels.length < 2) return null
  const index = level ? levels.indexOf(level) : -1
  const label = thinkingName[levels[index]] ?? '기본'
  // The thumb travels between its two inset centers, not edge to edge.
  const fraction = Math.max(0, index) / (levels.length - 1)
  return (
    <div className="model-reasoning">
      <b>{label}</b>
      <div className="reasoning-track">
        <div
          aria-hidden="true"
          style={{ backgroundSize: `calc(${fraction * 100}% + ${11 - 22 * fraction}px) 100%` }}
        >
          {levels.map((value, i) => (
            <i key={value} data-filled={i <= index} />
          ))}
        </div>
        <input
          type="range"
          aria-label="추론 강도"
          aria-valuetext={label}
          disabled={busy}
          min={0}
          max={levels.length - 1}
          value={Math.max(index, 0)}
          onChange={(e) => change(levels[e.currentTarget.valueAsNumber])}
        />
      </div>
      <button
        className="plain"
        disabled={busy || !selected}
        onClick={() => change(null)}
        aria-label="추론 강도 기본값으로 복원"
      >
        기본
      </button>
    </div>
  )
}

function modelKeys(name: string): string[] {
  try {
    const keys: unknown = JSON.parse(preference(name) ?? '[]')
    return Array.isArray(keys) ? keys.filter((k) => typeof k === 'string') : []
  } catch {
    return []
  }
}

export function ModelDialog({ thread: initial }: { thread: Thread }) {
  const { data, problem, busy, reload } = usePi()
  const { state, execute, busy: saving } = useOrbit()
  const thread = state.threads.find((t) => t.id === initial.id) ?? initial
  const [draft, setDraft] = useState<Pick<Thread, 'model' | 'thinking'> | null>(null)
  const { model, thinking } = draft ?? thread
  const current = modelContext(data, forThread(state, { ...thread, model }).model, undefined, thinking)
  const inherited = forThread(state, { ...thread, model: null }).model
  const [query, set] = useState('')
  const [pins, setPins] = useState(() => modelKeys('models.pinned'))
  const [recent] = useState(() => modelKeys('models.recent'))
  const options =
    data?.models.filter((m) => (m.key + ' ' + m.name).toLowerCase().includes(query.trim().toLowerCase())) ??
    []
  const sections = [
    { name: '즐겨찾기', items: options.filter((m) => pins.includes(m.key)) },
    {
      name: '최근 사용',
      items: recent.flatMap((key) => options.filter((m) => m.key === key && !pins.includes(key))),
    },
    { name: '모델', items: options.filter((m) => !pins.includes(m.key) && !recent.includes(m.key)) },
  ]
  function pin(key: string) {
    const next = pins.includes(key) ? pins.filter((k) => k !== key) : [key, ...pins]
    setPins(next)
    preference('models.pinned', JSON.stringify(next))
  }
  function choose(next: string | null) {
    const effective = (key?: string | null) => key || inherited || data?.defaultModel
    setDraft({ model: next, thinking: effective(next) === effective(model) ? thinking : null })
  }
  async function apply() {
    if (
      !draft ||
      ((model ?? null) === (thread.model ?? null) && (thinking ?? null) === (thread.thinking ?? null))
    )
      return true
    const saved = await execute({ type: 'model.pick', id: thread.id, model: model ?? null, thinking })
    if (saved && model)
      preference('models.recent', JSON.stringify([model, ...recent.filter((k) => k !== model)].slice(0, 4)))
    return !!saved
  }
  return (
    <Dialog title="모델 선택" beforeClose={apply}>
      <div className="model-filter">
        <Search aria-hidden="true" />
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
      <div className="model-columns">
        <div className="model-list">
          <button className="plain" aria-pressed={!model} disabled={saving} onClick={() => choose(null)}>
            <div>
              <b>상위 설정 따르기</b>
              <small>{inherited || data?.defaultModel || 'Pi 기본 모델'}</small>
            </div>
            {!model && <Check />}
          </button>
          {sections.map(
            ({ name, items }) =>
              items.length > 0 && (
                <div key={name}>
                  {(pins.length > 0 || recent.length > 0) && <h3>{name}</h3>}
                  {items.map((m) => (
                    <div key={m.key} className="model-choice">
                      <button
                        className="plain"
                        aria-pressed={model === m.key}
                        disabled={saving}
                        onClick={() => choose(m.key)}
                      >
                        <span className="truncate" title={m.key + (m.images ? ' · 이미지 지원' : '')}>
                          {m.name}
                        </span>
                        <small className="truncate">{m.key.split('/')[0]}</small>
                        {model === m.key && <Check />}
                      </button>
                      <button
                        className="plain pin-model"
                        aria-label={m.name + ' · 즐겨찾기'}
                        aria-pressed={pins.includes(m.key)}
                        onClick={() => pin(m.key)}
                      >
                        <Star />
                      </button>
                    </div>
                  ))}
                </div>
              ),
          )}
          {!busy && !options.length && (
            <p>
              {problem ? 'Pi 모델을 가져오지 못했습니다. 새로고침해 주세요.' : '일치하는 모델이 없습니다.'}
            </p>
          )}
        </div>
        {current.levels.length > 1 && (
          <fieldset className="reasoning-levels">
            <legend>추론 강도</legend>
            {[null, ...current.levels].map((level) => (
              <label key={level ?? 'default'}>
                <input
                  type="radio"
                  name="reasoning"
                  disabled={saving}
                  checked={current.selected === level}
                  onChange={() => setDraft({ model, thinking: level })}
                />
                {level ? thinkingName[level] : '기본'}
              </label>
            ))}
          </fieldset>
        )}
      </div>
      <ThinkingSlider current={current} change={(thinking) => setDraft({ model, thinking })} />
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
  const { data } = usePi()
  const current = modelContext(data, thread && forThread(state, thread).model, stats, thread?.thinking)
  const quota = state.quota
  return (
    <div className="usage-box">
      {thread?.kind === 'room' ? (
        <RoomUsage room={thread} />
      ) : (
        thread && (
          <section>
            <h3>{thread.name} · 세션 사용량</h3>
            <div className="meter-label">
              <span>{current.label}</span>
              <span>{current.thinking ? '추론 ' + current.thinking : ''}</span>
            </div>
            <div className="meter-label">
              컨텍스트
              <span>
                {current.capacity
                  ? (current.used == null ? '한도 ' : current.used.toLocaleString() + ' / ') +
                    current.capacity.toLocaleString() +
                    ' 토큰'
                  : '한도 정보 없음'}
              </span>
            </div>
            {current.capacity > 0 && current.used != null && (
              <progress aria-label="컨텍스트 사용량" value={current.used} max={current.capacity} />
            )}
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
                앱 조작은 제외됩니다.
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
  const pi = state.mode !== 'offline' && engine === 'orbit'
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
  add('new', '현재 탭에서 새 대화', () => void newSession(thread.id, thread.project))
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
  const current = modelContext(
    data,
    forThread(state, thread).model,
    state.usage?.[thread.id],
    thread.thinking,
  )
  const { label, thinking, capacity, used, percent } = current
  const room = thread.kind === 'room'
  const tooltip = room
    ? '참여 봇별 사용량과 한도'
    : !capacity
      ? '컨텍스트 한도 정보 없음 · 사용량 보기'
      : used == null
        ? '컨텍스트 한도 · ' + capacity.toLocaleString() + ' 토큰 · 사용량 집계 전'
        : '컨텍스트 · ' +
          used.toLocaleString() +
          ' / ' +
          capacity.toLocaleString() +
          ' 토큰 (' +
          percent +
          '% 사용)'
  return {
    imageProblem: !pi
      ? '이미지를 보내려면 Orbit 엔진으로 전환하세요.'
      : !room && current.images === false
        ? '이미지 입력을 지원하는 모델을 선택하세요.'
        : '',
    keydown,
    dismiss: () => hide(draft),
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
        {engine !== 'orbit' && (
          <span className="model-pick truncate" title={engineNames[engine]}>
            {engineNames[engine]}
          </span>
        )}
        {pi && (
          <>
            {!room && (
              <button
                className="plain model-pick"
                onClick={model}
                aria-haspopup="dialog"
                aria-expanded={sheet?.kind === 'model' && sheet.thread.id === thread.id}
                data-tip={'모델 선택 · ' + (current.key || label) + (thinking ? ' · 추론 ' + thinking : '')}
                aria-label={'모델 선택 · ' + label + (thinking ? ' · 추론 ' + thinking : '')}
              >
                <span className="truncate">{label}</span>
                {thinking && <small className="reasoning-value">{thinking}</small>}
                <ChevronDown />
              </button>
            )}
            <button className="plain usage-pick" aria-label={tooltip} data-tip={tooltip} onClick={usage}>
              {room ? (
                <Gauge />
              ) : (
                <svg className="context-ring" viewBox="0 0 20 20" aria-hidden="true">
                  <circle cx="10" cy="10" r="8" />
                  <circle
                    cx="10"
                    cy="10"
                    r="8"
                    pathLength="100"
                    strokeDasharray={Math.min(100, percent ?? 0) + ' 100'}
                  />
                </svg>
              )}
            </button>
          </>
        )}
      </>
    ),
  }
}
