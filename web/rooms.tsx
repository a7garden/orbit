import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { AtSign, Check, ChevronDown, ChevronRight, Plus, Settings2, UsersRound } from 'lucide-react'
import { pending, roomLimit, type Thread } from '../shared/model.ts'
import { audience, roomMembers, toggleRecipient } from '../shared/rooms.ts'
import { Avatar, Dialog, Empty, Save, useOrbit } from './ui.tsx'

const unavailable = (bot: Thread) => (bot.archived ? '보관됨' : bot.paused ? '일시 정지' : null)
export function RoomForm({ room, initial }: { room?: Thread; initial?: string[] }) {
  const { state, execute, go, edit, busy } = useOrbit()
  const [ids, pick] = useState<string[]>(() => room?.members ?? initial ?? [])
  const [first] = useState(ids)
  const [name, rename] = useState(room?.name ?? '')
  const [query, search] = useState('')
  const [confirm, ask] = useState(false)
  const options = state.threads.filter((t) => t.kind === 'staff' && (!t.archived || ids.includes(t.id)))
  const selected = ids.map((id) => options.find((b) => b.id === id)!).filter(Boolean)
  const fallback = selected.map((b) => b.name).join(', ')
  const title =
    fallback.length > 72 ? '단체방 ' + (state.threads.filter((t) => t.kind === 'room').length + 1) : fallback
  const valid = selected.length >= 2 && !selected.some((b) => b.archived) && selected.some((b) => !b.paused)
  const open = options.filter((b) => !b.archived)
  const locked = room && state.runs.some((r) => r.thread === room.id && pending(r.phase))
  const shown = options.filter((b) => b.name.toLowerCase().includes(query.toLowerCase().trim()))
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (locked || !valid || busy || confirm) return
    const fields = { name: name.trim() || title, members: ids }
    const id = await execute(
      room
        ? { type: 'room.edit', id: room.id, revision: room.roomRevision!, ...fields }
        : { type: 'room.add', ...fields },
    )
    if (id) {
      edit(null)
      go('thread', id)
    }
  }
  async function archive() {
    if (
      room &&
      (await execute({ type: 'room.archive', id: room.id, archived: true, revision: room.roomRevision! }))
    ) {
      edit(null)
      go('inbox')
    }
  }
  return (
    <Dialog title={room ? '단체방 설정' : '새 단체방'} unsaved={ids.join() !== first.join()}>
      {open.length < 2 && !room ? (
        <div className="room-needed">
          <UsersRound />
          <h3>함께 대화할 봇을 추가하세요</h3>
          <p>단체방에는 봇이 두 개 이상 필요해요. 새 봇을 직접 추가하거나 메인 봇에게 제안을 요청하세요.</p>
          <div className="actions">
            <button
              onClick={() => {
                edit(null)
                go('thread', state.threads.find((t) => t.main)?.id)
              }}
            >
              메인 봇과 대화
            </button>
            <button className="primary" onClick={() => edit({ kind: 'staff', inviteToRoom: open[0]?.id })}>
              <Plus />봇 추가
            </button>
          </div>
        </div>
      ) : (
        <form className="room-form" onSubmit={submit}>
          <label>
            단체방 이름
            <input
              autoFocus
              value={name}
              onChange={(e) => rename(e.target.value)}
              placeholder={title || '예: 출시 회의'}
              maxLength={72}
              disabled={!!locked}
            />
          </label>
          <div>
            <div className="room-roster-head">
              <b>참여 봇</b>
              <small>
                {ids.length} / {roomLimit}
              </small>
            </div>
            {options.length > 7 && (
              <input
                type="search"
                aria-label="봇 검색"
                placeholder="봇 검색"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            )}
            <div className="room-options">
              {shown.map((b) => {
                const index = ids.indexOf(b.id)
                return (
                  <button
                    key={b.id}
                    type="button"
                    className="plain room-option"
                    aria-pressed={index >= 0}
                    aria-label={b.name}
                    disabled={!!locked || (index < 0 && (ids.length === roomLimit || !!b.archived))}
                    onClick={() => pick(index >= 0 ? ids.filter((id) => id !== b.id) : [...ids, b.id])}
                  >
                    <Avatar thread={b} />
                    <span className="room-bio">
                      <b>{b.name}</b>
                      <small>{unavailable(b) ?? b.role}</small>
                    </span>
                    <span className="room-index">{index >= 0 ? index + 1 : ''}</span>
                  </button>
                )
              })}
              {!shown.length && <p>일치하는 봇이 없습니다.</p>}
            </div>
            <small className="room-note">
              {locked
                ? '진행 중인 응답을 마치거나 중단한 뒤 변경할 수 있어요.'
                : selected.some((b) => b.archived)
                  ? '보관된 봇을 목록에서 빼거나 먼저 복원하세요.'
                  : '봇을 2~6개 선택하세요. 번호순으로 답하고, 일시 정지한 봇은 건너뜁니다.'}
            </small>
          </div>
          <p className="room-note">
            이 방의 대화는 새로 참여한 봇도 참고할 수 있어요. 봇별 역할과 모델을 사용하며, 개인 대화와
            프로젝트 파일은 가져오지 않아요.
          </p>
          {room &&
            !locked &&
            (confirm ? (
              <div className="room-archive">
                <small>기록은 남아요. 설정 → 보관함에서 복원할 수 있습니다.</small>
                <button type="button" onClick={() => ask(false)}>
                  취소
                </button>
                <button type="button" disabled={busy} onClick={() => void archive()}>
                  보관하기
                </button>
              </div>
            ) : (
              <button type="button" className="plain room-archive-link" onClick={() => ask(true)}>
                단체방 보관
              </button>
            ))}
          {!confirm && <Save disabled={!valid || !!locked} label={room ? '저장' : '단체방 만들기'} />}
        </form>
      )}
    </Dialog>
  )
}

export function RoomHeader({ room }: { room: Thread }) {
  const { state, edit } = useOrbit()
  const members = roomMembers(room, state.threads)
  return (
    <div className="room-head">
      <button
        className="plain"
        aria-label="단체방 설정"
        disabled={!!room.archived}
        onClick={() => edit({ kind: 'room', room })}
      >
        <Avatar thread={room} />
        <b className="truncate">{room.name}</b>
        <span className="truncate">{members.map((t) => t.name).join(', ')}</span>
        <small>참여 봇 {members.length}</small>
        <Settings2 />
      </button>
    </div>
  )
}
export function RoomInfo({ room }: { room: Thread }) {
  const { state, go } = useOrbit()
  return (
    <section className="room-info">
      <h3>참여 봇 · {room.members?.length}</h3>
      {roomMembers(room, state.threads).map((bot, i) => {
        const current = state.runs.find(
          (r) => r.thread === room.id && r.speaker === bot.id && pending(r.phase),
        )
        const status =
          unavailable(bot) ?? (current ? (current.phase === 'queued' ? '응답 대기' : '답변 중') : '')
        return (
          <button
            className="plain room-option"
            key={bot.id}
            onClick={() => go('thread', bot.id)}
            title={bot.name + ' 개인 대화 열기'}
          >
            <Avatar thread={bot} />
            <span className="room-bio">
              <b>
                {i + 1}. {bot.name}
              </b>
              <small>{status || bot.model?.split('/').at(-1) || '기본 모델'}</small>
            </span>
            <ChevronRight />
          </button>
        )
      })}
      <p className="room-note">@로 답할 봇을 지정해도 대화는 방 전체에 공유됩니다.</p>
    </section>
  )
}
export function RoomEmpty({ room }: { room: Thread }) {
  return (
    <Empty title={room.name} icon={<Avatar thread={room} />}>
      <p className="copy">
        메시지를 보내면 참여 봇이 차례로 답해요.
        <br />
        특정 봇에게만 묻고 싶다면 @로 지정하세요.
      </p>
    </Empty>
  )
}
export function RoomUsage({ room }: { room: Thread }) {
  const { state } = useOrbit()
  return (
    <section>
      <h3>{room.name} · 봇별 세션 사용량</h3>
      {roomMembers(room, state.threads).map((b) => {
        const stats = state.usage?.[room.id + ':' + b.id]
        return (
          <div className="room-stat" key={b.id}>
            <Avatar thread={b} />
            <b className="truncate">{b.name}</b>
            <span>{stats ? stats.total.toLocaleString() + ' 토큰' : '기록 없음'}</span>
          </div>
        )
      })}
      <small>이 방에서 각 봇이 사용한 누적 토큰입니다. 개인 대화는 포함하지 않습니다.</small>
    </section>
  )
}

export function useRecipients(room: Thread, draft: string, replace: (s: string) => void, disabled: boolean) {
  const { state } = useOrbit()
  const members = roomMembers(room, state.threads)
  const isRoom = room.kind === 'room'
  const [open, setOpen] = useState(false)
  const [closed, dismiss] = useState<string | null>(null)
  const [index, move] = useState(0)
  const menu = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const target = audience(draft, members)
  const selected = target.directed ? target.bots : []
  const suffix = isRoom ? draft.match(/(?:^|[\s,，])@([^\n@]{0,72})$/u) : null
  const query = suffix?.[1]
  const filtered = members.filter(
    (b) => !unavailable(b) && (query == null || b.name.toLowerCase().startsWith(query.toLowerCase())),
  )
  const typing = query != null && filtered.length > 0 && closed !== draft
  const visible = isRoom && !disabled && (open || typing)
  const choices = typing ? filtered : members.filter((b) => !unavailable(b))
  const current = Math.max(0, Math.min(index, choices.length - 1))
  const label = target.error
    ? '봇 지정'
    : target.directed
      ? selected[0].name + (selected.length > 1 ? ' 외 ' + (selected.length - 1) : '')
      : '전체 ' + target.bots.length
  function close() {
    setOpen(false)
    dismiss(draft)
    move(0)
  }
  useEffect(() => {
    move(0)
    if (closed !== draft) dismiss(null)
  }, [draft])
  useEffect(() => {
    if (!visible) return
    const outside = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) close()
    }
    const escape = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && !e.isComposing) {
        e.stopPropagation()
        e.preventDefault()
        close()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape, true)
    }
  }, [visible, draft])
  useEffect(() => {
    if (visible) menu.current?.querySelector('[data-current=true]')?.scrollIntoView({ block: 'nearest' })
  }, [visible, current])
  function choose(bot?: Thread) {
    const base = typing && query != null ? draft.slice(0, -query.length - 1) : draft
    const text = typing && bot ? base + '@' + bot.name + ' ' : toggleRecipient(base, members, bot)
    close()
    replace(text)
  }
  function keydown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (!visible || e.nativeEvent.isComposing || !choices.length) return false
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      move((current + (e.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length)
      return true
    }
    if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
      e.preventDefault()
      choose(choices[current])
      return true
    }
    return false
  }
  return {
    keydown,
    error: isRoom ? target.error : undefined,
    fields: isRoom
      ? { recipients: target.bots.map((b) => b.id), roomRevision: room.roomRevision }
      : undefined,
    trigger: isRoom && !disabled && (
      <button
        type="button"
        className="plain room-target"
        ref={button}
        aria-expanded={visible}
        title="답할 봇 선택"
        aria-label={'답할 봇 선택 · ' + label}
        onClick={() => (visible ? close() : setOpen(true))}
      >
        <AtSign />
        <span className="truncate">{label}</span>
        <ChevronDown />
      </button>
    ),
    menu:
      isRoom &&
      !disabled &&
      (visible ? (
        <div className="room-mentions" role="group" aria-label="답할 봇" ref={menu}>
          <small>
            {typing
              ? '이름을 선택하면 @로 지정합니다.'
              : '답할 봇 선택 · 다른 참여 봇도 대화를 볼 수 있어요.'}
          </small>
          {!typing && (
            <button className="plain room-option" onClick={() => choose()} aria-pressed={!target.directed}>
              <UsersRound />
              전체{!target.directed && <Check />}
            </button>
          )}
          {choices.map((b, i) => (
            <button
              type="button"
              key={b.id}
              className="plain room-option"
              data-current={current === i}
              aria-pressed={selected.includes(b)}
              onClick={() => choose(b)}
            >
              <Avatar thread={b} />
              <span className="truncate">{b.name}</span>
              {selected.includes(b) && <Check />}
            </button>
          ))}
        </div>
      ) : (
        target.error && (
          <small className="room-warning" role="status">
            {target.error}
          </small>
        )
      )),
  }
}
