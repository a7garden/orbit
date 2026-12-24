import { measureEdges } from '../../web/scrollbars.ts'
import { useResource } from '../../web/resource.ts'
import { openChanges } from '../../web/links.tsx'
import { droppedFile, fileType } from './references.ts'
import { direct, Directions } from './steering.tsx'
import { Dictation } from './dictation.tsx'
import { useFiles } from './mentions.tsx'
import { QuoteSelection, TurnMap, useReadingPosition } from './navigation.tsx'
import { RunBar } from './run-bar.tsx'
import './conversation.css'
import { TaskDock } from '../../web/task-dock.tsx'
import { PhotoTile, RunImages } from '../../web/message-images.tsx'
import { imageTag, inPromptOrder, type MessageImage } from '../../shared/message-images.ts'
import { encodePhoto, insertPhotos, photoAtKey, removePhoto, type Photo } from './photos.ts'
import { nextMessage } from './follow-up.ts'
import { readTasks, type Task } from '../../shared/tasks.ts'
import { keyLabel, requestedSurface, useDevice } from '../../web/preferences.ts'
import { AddMenu, Addition } from './additions.tsx'
import { attachText, codeBlock, composeMessage, macControl, type MessageFile } from './composer.ts'
import { forThread } from '../../shared/preferences.ts'
import { RoomEmpty, RoomHeader, useRecipients } from '../../web/rooms.tsx'
import { useComposer } from '../../web/pi-controls.tsx'
import { OfferCard } from '../bots/team.tsx'
import { TurnReview } from './review.tsx'
import { QuestionPrompt } from './question.tsx'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  CalendarClock,
  Clock3,
  GitBranch,
  LoaderCircle,
  Pencil,
  Trash2,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
  Square,
} from 'lucide-react'
import { active, messageLimit, type Run, type Thread } from '../../shared/model.ts'
import { interpolate } from '../../web/locale.ts'
import { botLabel, botRole } from '../../web/builtin-labels.ts'
import { Avatar, Empty, Icon, Review, Time, useOrbit } from '../../web/ui.tsx'
import { ToolProgress } from '../../web/reply.tsx'
import { AppAnswer } from '../records/preview.tsx'
import { Phase } from '../activity/operations.tsx'

import { persistDraft, restoreDrafts } from './draft-store.ts'
type Draft = {
  text: string
  photos: Photo[]
  files: MessageFile[]
  nativeApp: string | null
  request: ReturnType<typeof crypto.randomUUID>
}
const drafts = new Map<string, Draft>()
export const recoverDrafts = () => restoreDrafts(drafts)
if (typeof window !== 'undefined')
  window.addEventListener('orbit-terminal-text', (event) => {
    const { id, selected, source } = (event as CustomEvent).detail
    if (typeof id !== 'string' || typeof selected !== 'string' || !selected || selected.length > 24000) return
    const prior = drafts.get(id)
    const text =
      (prior?.text ? prior.text + '\n\n' : '') +
      (source === 'browser' ? '[브라우저에서 선택한 요소]\n' : '[터미널에서 선택한 내용]\n') +
      selected
    const draft = { photos: [], files: [], nativeApp: null, ...prior, text, request: crypto.randomUUID() }
    drafts.set(id, draft)
    persistDraft(id, draft)
    window.dispatchEvent(new Event('orbit-drafts'))
    window.dispatchEvent(new CustomEvent('orbit-inserted', { detail: id }))
  })
const queuedDrafts = new Map<string, string>()
export const hasDrafts = () => drafts.size > 0 || queuedDrafts.size > 0
export function subscribeDrafts(notify: () => void) {
  window.addEventListener('orbit-drafts', notify)
  return () => window.removeEventListener('orbit-drafts', notify)
}

export function Chat({ thread: t }: { thread: Thread }) {
  const { state, execute, edit, busy, go, earlier, focus, passive, historyThread } = useOrbit()
  const device = useDevice()

  const allowed = forThread(state, t)
  const native = macControl(state, t, allowed)
  const [behind, setBehind] = useState(false)
  const [newer, notify] = useState(false)
  const messages = state.runs.filter(
    (r) => r.thread === t.id && r.phase !== 'approval' && (r.phase !== 'rejected' || r.id === focus),
  )
  // The server includes every queued run even when older history is paginated.
  useLayoutEffect(() => {
    if (!queuedDrafts.size) return
    const held = new Set(
      state.runs.filter((r) => isQueuedMessage(r) && r.queue_item === 2).map((r) => r.revision),
    )
    const before = queuedDrafts.size
    for (const revision of queuedDrafts.keys()) if (!held.has(revision)) queuedDrafts.delete(revision)
    if (before !== queuedDrafts.size) window.dispatchEvent(new Event('orbit-drafts'))
  }, [state.runs])
  const queued = messages.filter(isQueuedMessage)
  const rows = messages.filter((r) => !isQueuedMessage(r))
  const awaiting = state.runs.filter((r) => r.thread === t.id && r.phase === 'approval')
  const [draft, set] = useState(() => drafts.get(t.id)?.text || '')
  const [nativeApp, setNative] = useState<string | null>(() => drafts.get(t.id)?.nativeApp ?? null)
  const [files, setFiles] = useState<MessageFile[]>(() => drafts.get(t.id)?.files ?? [])
  const [photos, setPhotos] = useState<Photo[]>(() => drafts.get(t.id)?.photos ?? [])
  const [encoding, setEncoding] = useState(false)
  const highlights = useRef<HTMLDivElement>(null)
  const [reading, setReading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [notice, setNotice] = useState('')
  const [posting, setPosting] = useState(false)
  const request = useRef(drafts.get(t.id)?.request ?? crypto.randomUUID())
  useLayoutEffect(() => {
    if (draft || files.length || nativeApp)
      drafts.set(t.id, { text: draft, files, photos, nativeApp, request: request.current })
    else drafts.delete(t.id)
    persistDraft(t.id, drafts.get(t.id))
    window.dispatchEvent(new Event('orbit-drafts'))
  }, [t.id, draft, files, photos, nativeApp])
  const scroll = useRef<HTMLDivElement>(null)
  const sticky = useRef(true)
  const changed = useRef('')
  const position = useRef<{ height: number; top: number; count: number } | null>(null)
  const first = useRef(true)
  const targeted = focus && state.runs.some((r) => r.thread === t.id && r.id === focus)
  const loaded = rows.length > 0 && (passive || !historyThread || historyThread === t.id)
  useReadingPosition(t.id, scroll, sticky, !!targeted, loaded)
  function jump(row: HTMLElement) {
    sticky.current = false
    row.scrollIntoView({ block: 'start' })
    row.focus({ preventScroll: true })
  }
  function appendReference(value: string) {
    const next = (draft ? draft + '\n\n' : '') + value
    if (composeMessage(next, files).length > messageLimit) {
      setNotice('입력 한도를 넘습니다. 선택한 내용을 줄여 주세요.')
      return
    }
    caretAfterInsert.current = next.length
    replace(next)
  }
  useLayoutEffect(() => {
    const reveal = () => {
      const turn = scroll.current?.closest('.chat')?.querySelector<HTMLElement>('[data-turn="' + focus + '"]')
      if (turn) {
        sticky.current = false
        turn.scrollIntoView({ block: 'center' })
        turn.focus({ preventScroll: true })
      }
    }
    if (targeted) reveal()
    window.addEventListener('orbit-refocus', reveal)
    return () => window.removeEventListener('orbit-refocus', reveal)
  }, [targeted, focus])
  const input = useRef<HTMLTextAreaElement>(null)
  const disabled = !!t.paused || !!t.archived || state.mode === 'offline'
  const prompt = composeMessage(draft, files)
  const hasMessage = !!prompt.trim()
  const nativeMissing = nativeApp && !native?.ready
  const over = prompt.length - messageLimit
  const caretAfterInsert = useRef<number | null>(null)
  useLayoutEffect(() => {
    const field = input.current
    if (!field) return
    if (!CSS.supports('field-sizing', 'content')) {
      field.style.height = 'auto'
      field.style.height = field.scrollHeight + 'px'
    }
    const caret = caretAfterInsert.current
    if (caret !== null) {
      field.setSelectionRange(caret, caret)
      caretAfterInsert.current = null
    }
  }, [draft])
  const controls = useComposer(t, draft, replace, disabled)
  const browseProject = !disabled && t.kind !== 'room' ? t.project : null
  const branch = useResource<{ branch: string | null }>(
    browseProject ? 'project-branch?' + new URLSearchParams({ id: browseProject }) : undefined,
    rows.at(-1)?.finished,
  )?.data?.branch
  const mentions = useFiles(browseProject, draft, (text, caret) => {
    // An exact completion changes the selection, not the draft or its request ID.
    if (text === draft) {
      input.current?.setSelectionRange(caret, caret)
      return
    }
    caretAfterInsert.current = caret
    replace(text)
  })
  useEffect(() => {
    if (disabled || passive) return
    function receive(e: Event) {
      const { thread, value } = (e as CustomEvent).detail
      if (thread === t.id && typeof value === 'string') appendReference(value)
    }
    window.addEventListener('orbit-reference', receive)
    return () => window.removeEventListener('orbit-reference', receive)
  }, [disabled, passive, t.id, draft, files, photos])
  const imageProblem = photos.length && controls.imageProblem
  const reserved =
    hasMessage &&
    messages.some((r) => r.directions?.some((d) => d.request === request.current && d.status !== 'refused'))
  const problem =
    (reserved && '이 초안은 이미 추가 지시로 기록됐습니다. 실행 기록을 확인하세요.') ||
    imageProblem ||
    (nativeMissing
      ? '앱을 조작할 수 없습니다. 대상 앱을 다시 선택하거나 요청을 해제하세요.'
      : over > 0
        ? '첨부 내용을 포함해 ' + over.toLocaleString() + '자 초과했습니다.'
        : '')
  const sendKey = device.enter ? 'Enter' : keyLabel('Mod+Enter')
  const blocked = disabled || busy || posting || reading || encoding || !hasMessage || !!problem
  function setTarget(value: string | null) {
    request.current = crypto.randomUUID()
    setNative(value)
    requestAnimationFrame(() => input.current?.focus())
  }
  const chooseApp =
    native && !disabled
      ? () => edit({ kind: 'nativeTarget', app: nativeApp, agent: native.agent, select: setTarget })
      : undefined
  function changeFiles(next: MessageFile[]) {
    request.current = crypto.randomUUID()
    setFiles(next)
    setNotice('')
    input.current?.focus()
  }
  function removeImage(slot: number) {
    const { value, caret } = removePhoto(draft, slot, input.current?.selectionStart ?? draft.length)
    caretAfterInsert.current = caret
    replace(value)
  }
  async function attach(selected: File[]) {
    const field = input.current
    if (!field || !selected.length || disabled || busy || reading || encoding) return
    const pictures = selected.filter((file) => file.type.startsWith('image/'))
    const documents = selected.filter((file) => !file.type.startsWith('image/'))
    const { selectionStart, selectionEnd } = field
    const before = request.current
    setReading(true)
    setNotice('')
    try {
      const added = pictures.length
        ? insertPhotos(draft, photos, pictures, selectionStart, selectionEnd)
        : undefined
      const next = documents.length ? await attachText(documents, files) : undefined
      if (!field.isConnected) return
      if (before !== request.current) throw Error('초안이 바뀌었습니다. 파일을 다시 첨부하세요.')
      if (next) changeFiles(next)
      if (added) {
        caretAfterInsert.current = added.caret
        setPhotos(added.photos)
        set(added.value)
        request.current = crypto.randomUUID()
        field.focus()
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '파일을 읽지 못했습니다.')
    } finally {
      setReading(false)
    }
  }
  // macOS dispatches paste for Command-V. Also honor an explicit Control-V in this field.
  async function pasteControlV(field: HTMLTextAreaElement) {
    const before = request.current
    const { selectionStart, selectionEnd } = field
    try {
      const items = await navigator.clipboard.read()
      const files: File[] = []
      for (const item of items) {
        const type = item.types.find((type) => type.startsWith('image/'))
        if (type) files.push(new File([await item.getType(type)], 'paste', { type }))
      }
      const plain = items.find((item) => item.types.includes('text/plain'))
      const text = !files.length && plain ? await (await plain.getType('text/plain')).text() : ''
      if (
        before !== request.current ||
        !field.isConnected ||
        document.activeElement !== field ||
        field.selectionStart !== selectionStart ||
        field.selectionEnd !== selectionEnd
      )
        return
      field.setSelectionRange(selectionStart, selectionEnd)
      if (files.length) return attach(files)
      if (text) {
        const value = draft.slice(0, selectionStart) + text + draft.slice(selectionEnd)
        if (value.length > messageLimit) return setNotice('메시지는 12,000자까지 입력할 수 있습니다.')
        caretAfterInsert.current = selectionStart + text.length
        replace(value)
      }
    } catch {
      setNotice('클립보드를 읽지 못했습니다. ⌘V로 붙여넣어 주세요.')
    }
  }
  function insertCode() {
    const field = input.current
    if (!field) return
    const { value, caret } = codeBlock(draft, field.selectionStart, field.selectionEnd)
    if (value.length > messageLimit) return setNotice('코드 블록을 추가하려면 메시지를 줄여 주세요.')
    setNotice('')
    caretAfterInsert.current = caret
    replace(value)
  }

  function suggest(text: string) {
    if (!draft) replace(text)
  }
  const last = rows.at(-1)
  const followUp =
    device.suggestions &&
    !draft &&
    !files.length &&
    !photos.length &&
    !disabled &&
    nativeApp === null &&
    !awaiting.length &&
    !queued.length &&
    last?.phase === 'done' &&
    last.result &&
    !last.automation &&
    !last.speaker &&
    !last.offers?.some((o) => o.status === 'pending') &&
    !last.result.includes('```orbit-')
      ? nextMessage(last.prompt, last.result)
      : ''
  const activeRun = rows.find((r) => active(r.phase))
  const action =
    nativeApp || allowed.approve ? '승인 요청' : activeRun || queued.length ? '대기열에 추가' : '보내기'
  const [plan, setPlan] = useState<{ id: string; tasks: Task[] }>()
  const latest = activeRun ?? last
  const questions = state.questions?.filter((q) => q.thread === t.id) ?? []
  const scheduled = rows.filter((r) => r.phase === 'queued' && r.resume_at)
  const finalTasks = latest?.result ? readTasks(latest.result) : []
  const snapshot = plan?.id === latest?.id ? plan?.tasks : undefined
  const finished = snapshot?.every((task) => task.status === 'done' || task.status === 'skipped')
  const tasks = finalTasks.length ? finalTasks : latest?.phase === 'done' && !finished ? [] : (snapshot ?? [])
  const room = t.kind === 'room'
  const round = room ? (activeRun ?? rows.find((r) => r.phase === 'queued'))?.round_id : null
  const stopId = round || (activeRun?.phase === 'running' ? activeRun.id : null)
  const [stopping, setStopping] = useState<string>()
  async function stop() {
    if (!stopId || stopping || busy) return
    setStopping(stopId)
    try {
      await execute(round ? { type: 'room.stop', round } : { type: 'run.cancel', id: stopId })
    } finally {
      setStopping(undefined)
    }
  }
  useLayoutEffect(() => {
    if (passive) return
    function add(e: Event) {
      const value = (e as CustomEvent).detail
      if (typeof value !== 'string' || disabled || !input.current) return
      replace((draft ? draft + '\n' : '') + '선택: ' + value)
    }
    window.addEventListener('orbit-answer', add)
    return () => window.removeEventListener('orbit-answer', add)
  }, [draft, disabled, passive])
  function replace(text: string) {
    if (photos.length) setPhotos(photos.filter((p) => text.includes(imageTag(p.slot))))
    set(text)
    setNotice('')
    request.current = crypto.randomUUID()
    input.current?.focus()
  }
  useEffect(() => {
    const added = (event: Event) => {
      if ((event as CustomEvent).detail !== t.id) return
      const value = drafts.get(t.id)
      if (!value) return
      request.current = value.request
      set(value.text)
      setNotice('선택한 내용을 추가했습니다. 보내기 전에 민감한 정보가 없는지 확인하세요.')
    }
    window.addEventListener('orbit-inserted', added)
    return () => window.removeEventListener('orbit-inserted', added)
  }, [t.id])
  const audience = useRecipients(t, draft, replace, disabled)

  useLayoutEffect(() => {
    const view = scroll.current
    if (!view) return
    const paginating = !!position.current
    if (position.current && rows.length !== position.current.count) {
      view.scrollTop = position.current.top + view.scrollHeight - position.current.height
      position.current = null
    }
    const follow = () => {
      if (!view.clientHeight) return
      if (sticky.current) view.scrollTop = view.scrollHeight
      const away = measureEdges(view) >= 6
      setBehind(away)
      if (!away) notify(false)
    }
    const revision = last ? last.id + ':' + last.phase : ''
    if (!first.current && !paginating && changed.current !== revision) {
      if (device.follow === 'always') sticky.current = true
      if (!sticky.current) notify(true)
    }
    changed.current = revision
    if (loaded) first.current = false
    const observer = new ResizeObserver(follow)
    observer.observe(view)
    for (const child of view.children) observer.observe(child)
    follow()
    if (device.follow === 'never') sticky.current = false
    return () => observer.disconnect()
  }, [rows.length, last?.id, last?.phase, activeRun?.id, device.follow, loaded])
  const canSteer =
    !!activeRun &&
    state.steerable?.includes(activeRun.id) &&
    !disabled &&
    !room &&
    !allowed.approve &&
    !questions.length
  const directDraft =
    canSteer && !reserved && !nativeApp && !files.length && !photos.length && !draft.startsWith('/')
  async function send(steer = false) {
    if (blocked || (steer && !directDraft)) return
    if (controls.submit()) return
    if (audience.error) return
    const sent = request.current
    const images: MessageImage[] = []
    if (photos.length) {
      setEncoding(true)
      try {
        for (const photo of inPromptOrder(draft, photos)) images.push(await encodePhoto(photo))
        if (sent !== request.current || !input.current?.isConnected) return
      } catch (error) {
        setNotice(error instanceof Error ? error.message : '이미지를 읽을 수 없습니다.')
        return
      } finally {
        setEncoding(false)
      }
    }
    setPosting(true)
    const id = await (
      steer && activeRun
        ? direct({ id: activeRun.id, thread: t.id, request: sent, prompt }, setNotice)
        : execute({
            type: 'message.send',
            thread: t.id,
            prompt,
            ...audience.fields,
            request: sent,
            images: images.length ? images : undefined,
            nativeApp: nativeApp?.trim(),
          })
    ).finally(() => setPosting(false))
    if (id) {
      if (drafts.get(t.id)?.request === sent) {
        drafts.delete(t.id)
        persistDraft(t.id)
        window.dispatchEvent(new Event('orbit-drafts'))
      }
      if (request.current !== sent || !input.current?.isConnected) return
      if (nativeApp || allowed.approve) {
        setNative(null)
        edit({ kind: 'run', id })
      }
      setFiles([])
      setPhotos([])
      setNotice('')
      set((current) => (current === draft ? '' : current))
      request.current = crypto.randomUUID()
      if (device.jump && scroll.current) {
        sticky.current = device.follow !== 'never'
        scroll.current.scrollTop = scroll.current.scrollHeight
        notify(false)
      }
      input.current?.focus()
    }
  }
  return (
    <section className="chat">
      {room && <RoomHeader room={t} />}
      <TurnMap rows={rows} scroll={scroll} jump={jump} />
      <div
        ref={scroll}
        className="transcript"
        tabIndex={-1}
        aria-label="대화 내역"
        onWheel={(e) => {
          // Stop following before ResizeObserver can undo an upward gesture.
          if (e.deltaY < 0 && !e.ctrlKey && e.currentTarget.scrollTop > 0) sticky.current = false
        }}
        onScroll={(e) => {
          const v = e.currentTarget
          const end = measureEdges(v) < 6
          setBehind(!end)
          sticky.current = device.follow !== 'never' && end
          if (end) notify(false)
        }}
      >
        {state.earlier && (
          <button
            className="plain more"
            onClick={() => {
              const view = scroll.current
              if (view)
                position.current = { height: view.scrollHeight, top: view.scrollTop, count: rows.length }
              sticky.current = false
              earlier()
            }}
          >
            이전 대화 더 보기
          </button>
        )}
        {rows.length || awaiting.length || queued.length ? (
          <div className="messages">
            {rows.map((r, i) => {
              const bot = r.speaker ? (state.threads.find((b) => b.id === r.speaker) ?? t) : t

              const sameQuestion = !!r.round_id && rows[i - 1]?.round_id === r.round_id
              return (
                <div
                  className={
                    'turn' + (sameQuestion ? ' next-speaker' : '') + (r.id === focus ? ' found-turn' : '')
                  }
                  key={r.id}
                  data-turn={r.id}
                  tabIndex={-1}
                >
                  {r.automation ? (
                    <button className="inline-event plain" onClick={() => edit({ kind: 'run', id: r.id })}>
                      <Clock3 />
                      {r.title}
                      <Time at={r.created} />
                      <Phase run={r} />
                    </button>
                  ) : (
                    !sameQuestion && (
                      <>
                        <RunImages run={r} />
                        <div className="request-line">
                          <p className="bubble copy">{r.prompt}</p>
                          {!room &&
                            !r.connector &&
                            !r.native_app &&
                            !r.isolated &&
                            ['done', 'failed', 'cancelled'].includes(r.phase) &&
                            !disabled &&
                            !draft &&
                            !files.length &&
                            !photos.length &&
                            !nativeApp && (
                              <button
                                type="button"
                                className={
                                  r.phase === 'failed' ? 'plain retry-request' : 'icon reuse-request'
                                }
                                aria-label={
                                  r.phase === 'failed' ? '다시 시도할 초안 만들기' : '수정해서 다시 쓰기'
                                }
                                data-tip={r.phase === 'failed' ? undefined : '수정해서 다시 쓰기'}
                                onClick={() => {
                                  replace(r.prompt)
                                  setNotice(
                                    '이전 요청의 텍스트를 복사했습니다. 필요하면 이미지를 다시 첨부하세요. 보내면 새 요청으로 실행됩니다.',
                                  )
                                }}
                              >
                                {r.phase === 'failed' ? (
                                  '다시 시도할 초안 만들기'
                                ) : (
                                  <Pencil size={14} aria-hidden />
                                )}
                              </button>
                            )}
                        </div>
                      </>
                    )
                  )}
                  {r.directions?.length ? (
                    <Directions
                      run={r}
                      recover={
                        !draft && !disabled && !files.length && !photos.length && !nativeApp
                          ? replace
                          : undefined
                      }
                    />
                  ) : null}
                  {(r.result ||
                    r.phase === 'running' ||
                    r.phase === 'starting' ||
                    (device.tools && r.activity && r.phase === 'cancelled')) && (
                    <div className="message">
                      <div className="line">
                        <Avatar thread={bot} />
                        <b>{r.speaker_name ?? botLabel(t)}</b>
                        <Time at={r.finished ?? r.created} />
                        {t.project &&
                          !room &&
                          !t.archived &&
                          r.phase === 'done' &&
                          !r.automation &&
                          !r.native_app &&
                          !r.isolated &&
                          !r.connector && (
                            <button
                              className="plain handoff"
                              disabled={busy}
                              title="여기까지의 최근 대화 텍스트를 새 대화에 전달합니다. 파일은 공유합니다."
                              onClick={async () => {
                                const project = t.project!
                                const id = await execute({
                                  type: 'project.session',
                                  project,
                                  fork: r.id,
                                  name: '분기 · ' + t.name.slice(0, 40),
                                })
                                if (id) go('thread', id)
                              }}
                            >
                              분기
                            </button>
                          )}
                        {r.phase === 'done' &&
                          !room &&
                          !t.archived &&
                          state.mode !== 'offline' &&
                          (r.depth ?? 0) < (state.policy?.delegation ?? 1) &&
                          state.threads.some(
                            (bot) =>
                              bot.id !== t.id &&
                              bot.kind === 'staff' &&
                              bot.project === t.project &&
                              !bot.archived &&
                              !bot.paused,
                          ) && (
                            <button
                              className="plain handoff"
                              onClick={() => edit({ kind: 'delegate', run: r })}
                            >
                              위임
                            </button>
                          )}
                      </div>
                      {(r.result || r.phase === 'cancelled') && r.phase !== 'done' ? (
                        <>
                          {r.result && <p className="copy">{r.result}</p>}
                          {device.tools && r.activity && <ToolProgress saved={r.activity} />}
                        </>
                      ) : (
                        <>
                          <AppAnswer
                            text={r.result || ''}
                            activity={device.tools && r.phase === 'done' ? r.activity : undefined}
                            thread={t}
                            interactive={state.intelligence !== false}
                            allow={
                              !!r.result &&
                              !r.isolated &&
                              !r.connector &&
                              !r.automation &&
                              !r.speaker &&
                              !r.native_app
                            }
                            pending={
                              r.result
                                ? undefined
                                : {
                                    run: r,
                                    details: device.tools,
                                    onTasks: (tasks) => setPlan({ id: r.id, tasks }),
                                  }
                            }
                          />
                          {state.reviews?.includes(r.id) && location.hostname === '127.0.0.1' && (
                            <>
                              <TurnReview id={r.id} />
                              {t.project && !passive && (
                                <button
                                  type="button"
                                  className="plain handoff"
                                  onClick={() => openChanges(t.project!, r.id)}
                                >
                                  우측 패널에서 비교
                                </button>
                              )}
                            </>
                          )}
                          {r.offers?.map((o) => (
                            <OfferCard key={o.id} offer={o} />
                          ))}
                        </>
                      )}
                    </div>
                  )}
                  {!r.automation &&
                    !(r.phase === 'queued' && r.resume_at) &&
                    !['done', 'running', 'starting'].includes(r.phase) && (
                      <button className="inline-event plain" onClick={() => edit({ kind: 'run', id: r.id })}>
                        {r.speaker && !r.result && (
                          <>
                            <Avatar thread={bot} />
                            {r.speaker_name}
                          </>
                        )}
                        <Phase run={r} />
                        <Time at={r.created} />
                      </button>
                    )}
                </div>
              )
            })}
          </div>
        ) : room ? (
          <RoomEmpty room={t} />
        ) : (
          <Empty icon={<Avatar thread={t} />} title={botLabel(t)}>
            <span className="mission-scope">
              {t.main
                ? '메인 봇 · 전용 폴더'
                : t.project
                  ? t.project + (t.kind === 'staff' ? ' · 봇' : ' · 프로젝트 대화')
                  : t.kind === 'staff'
                    ? '전담 봇 · 전용 폴더'
                    : '개인 대화 · 전용 폴더'}
            </span>
            <p className="copy">
              {t.main
                ? '목표를 바로 지시하거나 전담 봇 구성을 요청하세요.'
                : botRole(t) ||
                  (t.project
                    ? '이 폴더의 파일과 지침을 바탕으로 작업을 시작합니다.'
                    : '독립된 세션에서 새 작업을 시작합니다.')}
            </p>
            {!disabled && !draft && !files.length && !nativeApp && (
              <div className="starter-grid">
                {!!t.main ? (
                  <>
                    <button
                      type="button"
                      className="starter-card"
                      onClick={() => suggest('시장 동향을 조사하고 출처를 정리할 봇을 만들어 줘.')}
                    >
                      <span className="starter-top">
                        <Sparkles />
                        <b>전담 봇 제안받기</b>
                        <ArrowUpRight />
                      </span>
                      <small>역할에 맞는 봇 구성안을 받아 검토 후 생성</small>
                    </button>
                    <button
                      type="button"
                      className="starter-card"
                      onClick={() => edit({ kind: 'automation', thread: t.id })}
                    >
                      <span className="starter-top">
                        <CalendarClock />
                        <b>정기 자동화 만들기</b>
                        <ArrowUpRight />
                      </span>
                      <small>매일 또는 매주 정해진 시각에 브리핑 예약</small>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="starter-card"
                      onClick={() =>
                        suggest(
                          t.project
                            ? '이 폴더의 구조와 주요 파일을 읽고 작업 전에 알아야 할 내용을 정리해 줘. 파일은 수정하지 마.'
                            : '네 역할에 맞게 어떤 업무를 맡길 수 있는지 예시 세 가지와 함께 알려줘.',
                        )
                      }
                    >
                      <span className="starter-top">
                        <Sparkles />
                        <b>{t.project ? '폴더 구조 파악' : '맡길 수 있는 일'}</b>
                        <ArrowUpRight />
                      </span>
                      <small>
                        {t.project
                          ? '파일 수정 없이 프로젝트 맥락을 먼저 정리'
                          : '이 봇에게 적합한 대표 업무 확인'}
                      </small>
                    </button>
                    {t.kind === 'staff' && !t.archived ? (
                      <button
                        type="button"
                        className="starter-card"
                        onClick={() => edit({ kind: 'automation', thread: t.id })}
                      >
                        <span className="starter-top">
                          <CalendarClock />
                          <b>정기 자동화 만들기</b>
                          <ArrowUpRight />
                        </span>
                        <small>반복 점검이나 보고를 일정에 맞춰 실행</small>
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="starter-card"
                        onClick={() =>
                          suggest(
                            '프로젝트의 기존 문서를 참고해 실행 방법과 검증 순서를 알려줘. 명령은 실행하지 마.',
                          )
                        }
                      >
                        <span className="starter-top">
                          <Sparkles />
                          <b>실행 방법 확인</b>
                          <ArrowUpRight />
                        </span>
                        <small>명령 실행 전 빌드·검증 절차를 먼저 점검</small>
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </Empty>
        )}
      </div>
      {behind && (
        <div className="latest-anchor">
          <button
            type="button"
            className="latest-button"
            aria-label={newer ? '새 메시지로 이동' : '최신 메시지로 이동'}
            title="최신 메시지로 이동"
            onClick={() => {
              const view = scroll.current
              if (!view) return
              view.focus({ preventScroll: true })
              const reduce = device.reduce || matchMedia('(prefers-reduced-motion: reduce)').matches
              view.scrollTo({ top: view.scrollHeight, behavior: reduce ? 'instant' : 'smooth' })
            }}
          >
            <ArrowDown size={16} aria-hidden />
            {newer && <span aria-hidden />}
          </button>
        </div>
      )}
      <div className="composer">
        <div className="work-dock">
          {!disabled && <QuoteSelection scroll={scroll} insert={appendReference} />}
          {questions.length + awaiting.length > 1 && (
            <strong>확인 필요 {questions.length + awaiting.length}</strong>
          )}
          {questions.map((q) => (
            <QuestionPrompt key={q.id} question={q} />
          ))}
          {awaiting.map((r) => (
            <div className="request chat-approval orbit-enter" data-turn={r.id} tabIndex={-1} key={r.id}>
              <div className="request-head">
                <div className="line">
                  <span className="phase approval">
                    <ShieldCheck />
                    승인 대기
                  </span>
                  <b>{r.title || '실행 승인 요청'}</b>
                </div>
                <Time at={r.created} />
              </div>
              <RunImages run={r} />
              <p className="request-prompt copy">{r.prompt}</p>
              <Review
                run={r}
                redirect={
                  !disabled &&
                  !draft &&
                  !files.length &&
                  !photos.length &&
                  !nativeApp &&
                  !room &&
                  !r.automation &&
                  !r.native_app &&
                  !r.isolated &&
                  !r.connector &&
                  !r.imageSlots?.length
                    ? () => {
                        if (input.current?.isConnected && !drafts.get(t.id)) replace(r.prompt)
                      }
                    : undefined
                }
              />
            </div>
          ))}

          {scheduled.map((r) => (
            <RunBar key={r.id} run={r} jump={() => {}} />
          ))}
          {!questions.length && !awaiting.length && latest && !scheduled.includes(latest) && (
            <RunBar
              key={latest.id}
              run={latest}
              jump={() => {
                const row = scroll.current?.querySelector<HTMLElement>('[data-turn="' + latest.id + '"]')
                if (row) jump(row)
              }}
            />
          )}
          {!!queued.length && (
            <section className="message-queue" aria-label="전송 대기 메시지">
              {queued.map((run) => (
                <QueuedMessage
                  key={run.id}
                  run={run}
                  move={
                    canSteer && activeRun && run === queued[0] && !run.imageSlots?.length && !posting && !busy
                      ? async () => {
                          setPosting(true)
                          try {
                            await direct(
                              {
                                id: activeRun.id,
                                thread: t.id,
                                request: run.revision,
                                prompt: run.prompt,
                                queued: { id: run.id, revision: run.revision },
                              },
                              setNotice,
                            )
                          } finally {
                            setPosting(false)
                          }
                        }
                      : undefined
                  }
                />
              ))}
            </section>
          )}
          {device.tools && latest && tasks.length > 0 && (
            <TaskDock
              key={latest.id}
              tasks={tasks.map((task) =>
                !activeRun && task.status === 'running'
                  ? { ...task, status: latest.phase === 'failed' ? 'failed' : 'pending' }
                  : task,
              )}
            />
          )}
        </div>
        {t.archived ? (
          <div className="composer-banner">
            <span>
              {room ? '보관된 단체방입니다.' : '보관한 대화입니다.'} 복원하면 대화를 이어갈 수 있습니다.
            </span>
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                void execute(
                  room
                    ? { type: 'room.archive', id: t.id, revision: t.roomRevision!, archived: false }
                    : t.kind === 'project'
                      ? { type: 'session.archive', id: t.id, archived: false }
                      : { type: 'staff.archive', id: t.id, archived: false },
                )
              }
            >
              대화 복원
            </button>
          </div>
        ) : t.paused ? (
          <div className="composer-banner">
            <span>일시 정지된 대화입니다. 재개하면 메시지를 보낼 수 있습니다.</span>
            <button
              className="primary"
              disabled={busy}
              onClick={() => void execute({ type: 'thread.pause', id: t.id, paused: false })}
            >
              <Play />
              대화 재개
            </button>
          </div>
        ) : state.mode === 'offline' ? (
          <div className="composer-banner">
            <span>관리 전용 모드입니다. Pi를 연결하면 대화를 실행할 수 있습니다.</span>
            <button onClick={() => go('settings')}>실행 환경 보기</button>
          </div>
        ) : null}

        <div
          className="editor"
          data-dragging={dragging || undefined}
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes('Files') && !e.dataTransfer.types.includes(fileType)) return
            e.preventDefault()
            const enabled = !disabled && !busy && !reading && !encoding
            e.dataTransfer.dropEffect = enabled ? 'copy' : 'none'
            setDragging(enabled)
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false)
          }}
          onDrop={(e) => {
            setDragging(false)
            if (e.dataTransfer.types.includes(fileType)) {
              e.preventDefault()
              if (!browseProject || busy || reading || encoding) return
              const value = droppedFile(e.dataTransfer.getData(fileType), browseProject)
              if (value) appendReference(value + ' ')
              else setNotice('같은 프로젝트의 파일만 참조할 수 있습니다.')
              return
            }
            if (!e.dataTransfer.types.includes('Files')) return
            e.preventDefault()
            void attach(Array.from(e.dataTransfer.files))
          }}
        >
          {controls.menu}
          {audience.menu}
          {photos.length > 0 && (
            <div className="photo-strip">
              {photos.map(({ slot, file }) => (
                <PhotoTile
                  key={slot}
                  source={file}
                  slot={slot}
                  remove={() => removeImage(slot)}
                  annotate={
                    disabled || posting || encoding
                      ? undefined
                      : (edited) => {
                          request.current = crypto.randomUUID()
                          setPhotos((old) =>
                            old.map((photo) => (photo.slot === slot ? { ...photo, file: edited } : photo)),
                          )
                        }
                  }
                />
              ))}
            </div>
          )}
          {(nativeApp || files.length > 0) && (
            <div className="message-additions">
              {nativeApp && (
                <Addition
                  native
                  label={'조작할 앱 변경 · ' + nativeApp}
                  open={chooseApp}
                  remove={() => setTarget(null)}
                >
                  {'앱 조작 · ' + nativeApp}
                </Addition>
              )}
              {files.map((file, i) => (
                <Addition
                  key={i}
                  label={file.name + ' 내용 보기'}
                  open={() => edit({ kind: 'messageFile', ...file })}
                  remove={() => changeFiles(files.filter((_, j) => i !== j))}
                  disabled={reading}
                >
                  {file.name}
                </Addition>
              ))}
            </div>
          )}
          {(posting || notice || problem || reading || encoding) && (
            <div className="composer-notice" role="status">
              {posting
                ? '전송 확인 중…'
                : problem || notice || (encoding ? '이미지 준비 중…' : '파일을 읽는 중…')}
              {reserved && !posting && (
                <button
                  type="button"
                  className="plain"
                  onClick={() => {
                    setNotice('')
                    replace('')
                  }}
                >
                  초안 비우기
                </button>
              )}
              {notice && !problem && (
                <button className="plain" onClick={() => setNotice('')}>
                  닫기
                </button>
              )}
            </div>
          )}
          <div className="composer-input">
            {photos.length > 0 && (
              <div className="image-markers" aria-hidden="true" ref={highlights}>
                {draft
                  .split(/(\[이미지 #\d+\])/g)
                  .map((part, i) =>
                    photos.some((p) => imageTag(p.slot) === part) ? <mark key={i}>{part}</mark> : part,
                  )}
                {'\u200b'}
              </div>
            )}
            {mentions.menu}
            <textarea
              aria-label="메시지"
              aria-controls={mentions.controls}
              aria-activedescendant={mentions.active}
              onSelect={(e) => mentions.move(e.currentTarget)}
              onBlur={(e) => mentions.blur(e.relatedTarget)}
              autoFocus={requestedSurface(t.id) === 'chat'}
              rows={1}
              spellCheck={device.spell}
              autoCorrect={device.spell ? 'on' : 'off'}
              ref={input}
              disabled={disabled}
              value={draft}
              maxLength={messageLimit}
              placeholder={
                followUp
                  ? followUp + '   ⇥ Tab'
                  : t.paused
                    ? '일시 정지된 대화입니다'
                    : state.mode === 'offline'
                      ? 'Pi 연결이 필요합니다'
                      : t.archived
                        ? '보관한 대화입니다'
                        : nativeApp
                          ? interpolate('{app}에서 할 일을 적어 주세요', { app: nativeApp })
                          : room
                            ? '전체에 메시지 보내기 · @로 봇 지정'
                            : t.main
                              ? '무엇이든 물어보세요'
                              : t.kind === 'staff'
                                ? interpolate('{name}에게 메시지 보내기…', { name: t.name })
                                : browseProject
                                  ? '메시지 보내기 · @파일 경로 · /명령'
                                  : '메시지 보내기…'
              }
              onScroll={(e) => {
                if (highlights.current) highlights.current.scrollTop = e.currentTarget.scrollTop
              }}
              onPaste={(e) => {
                const pasted = Array.from(e.clipboardData.files).filter((file) =>
                  file.type.startsWith('image/'),
                )
                if (!pasted.length) return
                e.preventDefault()
                void attach(pasted)
              }}
              onChange={(e) => {
                mentions.move(e.currentTarget)
                replace(e.target.value)
              }}
              onKeyDown={(e) => {
                if (
                  e.nativeEvent.isComposing ||
                  mentions.keydown(e) ||
                  audience.keydown(e) ||
                  controls.keydown(e)
                )
                  return
                if (followUp && e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
                  e.preventDefault()
                  replace(followUp)
                  return
                }
                if (
                  e.isTrusted &&
                  e.ctrlKey &&
                  !e.metaKey &&
                  !e.altKey &&
                  !e.shiftKey &&
                  e.code === 'KeyV' &&
                  /Mac/.test(navigator.platform)
                ) {
                  e.preventDefault()
                  if (!e.repeat) void pasteControlV(e.currentTarget)
                  return
                }
                const { selectionStart, selectionEnd } = e.currentTarget
                if (photos.length && selectionStart === selectionEnd) {
                  const photo = photoAtKey(draft, photos, selectionStart, e.key)
                  if (photo) {
                    e.preventDefault()
                    removeImage(photo.slot)
                    return
                  }
                }
                if (e.key === 'Enter' && !e.shiftKey && (device.enter || e.metaKey || e.ctrlKey)) {
                  e.preventDefault()
                  void send()
                }
              }}
            />
          </div>
          <div className="editor-tools">
            <div className="editor-context">
              {!disabled && (
                <AddMenu
                  onOpen={controls.dismiss}
                  attach={attach}
                  insert={insertCode}
                  native={chooseApp}
                  disabled={reading || encoding || busy}
                />
              )}
              {audience.trigger}
              {branch && (
                <button
                  className="plain branch-ref"
                  title={branch}
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('orbit-panel', { detail: 'files' }))}
                >
                  <GitBranch size={13} />
                  <span className="truncate">{branch}</span>
                </button>
              )}
              {!disabled && !room && (nativeApp || allowed.approve) && (
                <span className="approval-scope" title="실행 전 승인 요청">
                  <ShieldCheck size={14} />
                  승인 필요
                </span>
              )}
            </div>

            {!disabled && hasMessage && files.length > 0 && (
              <span className="composer-hint">{prompt.length.toLocaleString()} / 12,000</span>
            )}
            {!disabled && <div className="composer-models">{controls.controls}</div>}
            {!disabled && !passive && !posting && !encoding && !reading && (
              <Dictation append={appendReference} notice={setNotice} />
            )}
            <div className="send-actions">
              {stopId && (
                <Icon
                  label={stopping === stopId ? '중단 중…' : round ? '이번 질문의 답변 중단' : '실행 중단'}
                  className="icon stop-btn"
                  aria-busy={stopping === stopId}
                  disabled={busy || !!stopping}
                  onClick={() => void stop()}
                >
                  {stopping === stopId ? <LoaderCircle className="spin" /> : <Square />}
                </Icon>
              )}
              {hasMessage && directDraft && (
                <button
                  type="button"
                  className="plain steer-now"
                  disabled={blocked}
                  title="대기열에 넣지 않고 현재 실행에 전달합니다."
                  onClick={() => void send(true)}
                >
                  지금 지시
                </button>
              )}
              {(!stopId || hasMessage) && (
                <Icon
                  label={action + ' (' + sendKey + ')'}
                  className={'icon primary send' + (hasMessage && action !== '보내기' ? ' labeled' : '')}
                  disabled={blocked || !!audience.error}
                  onClick={() => void send()}
                >
                  {hasMessage && action !== '보내기' && <span>{action}</span>}
                  <ArrowUp />
                </Icon>
              )}
            </div>
          </div>
        </div>
        {state.mode === 'preview' && <small>미리보기 · 로컬 테스트 모델</small>}
      </div>
    </section>
  )
}

function isQueuedMessage(run: Run) {
  return (
    run.phase === 'queued' &&
    (run.queue_item === 1 || run.queue_item === 2) &&
    !run.attempts &&
    !run.resume_at
  )
}

function QueuedMessage({ run, move }: { run: Run; move?: () => Promise<void> }) {
  const { execute, busy } = useOrbit()
  const { id, revision, prompt } = run
  const held = run.queue_item === 2
  const [draft, setDraft] = useState(() => ({ revision, text: queuedDrafts.get(revision) ?? prompt }))
  const text = draft.revision === revision ? draft.text : prompt
  function change(value: string) {
    if (value === prompt) queuedDrafts.delete(revision)
    else queuedDrafts.set(revision, value)
    setDraft({ revision, text: value })
    window.dispatchEvent(new Event('orbit-drafts'))
  }
  const field = useRef<HTMLTextAreaElement>(null)
  const opening = useRef(false)
  useLayoutEffect(() => {
    if (held && opening.current) {
      opening.current = false
      field.current?.focus()
    }
  }, [held])
  async function start() {
    opening.current = true
    if (!(await execute({ type: 'queue.hold', id, revision }))) opening.current = false
  }
  function release(value: string) {
    if (!busy && value.trim()) void execute({ type: 'queue.edit', id, revision, prompt: value })
  }
  return (
    <div className="queued-message" data-turn={id} tabIndex={-1}>
      {held && (
        <>
          <RunImages run={run} />
          <textarea
            ref={field}
            aria-label="대기 메시지 편집"
            maxLength={messageLimit}
            value={text}
            readOnly={busy}
            onChange={(e) => change(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Escape') {
                e.stopPropagation()
                change(prompt)
              }
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                release(text)
              }
            }}
          />
        </>
      )}
      <div className="line">
        <Clock3 size={13} aria-hidden />
        {held ? (
          <>
            <span className="queue-label">전송 보류</span>
            <button className="plain" disabled={busy} onClick={() => release(prompt)}>
              원문으로 재개
            </button>
            <button disabled={busy || !text.trim()} onClick={() => release(text)}>
              저장
            </button>
          </>
        ) : (
          <>
            <span>전송 대기</span>
            <span className="queue-label truncate" title={prompt}>
              {prompt}
            </span>
            {move && (
              <button
                type="button"
                className="plain steer-now"
                title="대기열에서 빼고 현재 실행에 전달합니다."
                onClick={() => void move()}
              >
                지금 지시
              </button>
            )}
            <Icon label="대기 메시지 편집" disabled={busy} onClick={() => void start()}>
              <Pencil />
            </Icon>
          </>
        )}
        <Icon
          label="대기 메시지 삭제"
          disabled={busy}
          onClick={() => void execute({ type: 'queue.remove', id, revision })}
        >
          <Trash2 />
        </Icon>
      </div>
    </div>
  )
}

export function ThreadTools({ thread: t }: { thread: Thread }) {
  const { busy, execute } = useOrbit()
  if (t.archived)
    return (
      <button
        disabled={busy}
        onClick={() =>
          void execute(
            t.kind === 'room'
              ? { type: 'room.archive', id: t.id, revision: t.roomRevision!, archived: false }
              : t.kind === 'project'
                ? { type: 'session.archive', id: t.id, archived: false }
                : { type: 'staff.archive', id: t.id, archived: false },
          )
        }
      >
        {t.kind === 'room' ? '단체방 복원' : t.kind === 'project' ? '대화 복원' : '봇 복원'}
      </button>
    )
  return (
    <button
      className="plain"
      disabled={busy}
      title="대기 중인 요청과 예약을 멈춥니다. 진행 중인 실행은 별도로 중단하세요."
      onClick={() => void execute({ type: 'thread.pause', id: t.id, paused: !t.paused })}
    >
      {t.paused ? <Play /> : <Pause />}
      {t.paused ? '대화 재개' : '일시 정지'}
    </button>
  )
}
