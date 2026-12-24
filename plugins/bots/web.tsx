import type { WebFacet } from '../../web/host.ts'
import { text } from '../../web/locale.ts'
import { railState, rankSignals } from '../../shared/sidebar.ts'
import { RailRow, type Row, type SectionProps } from '../../web/rail.tsx'
import { Pane } from '../../web/pane.tsx'
import { Avatar, useOrbit, Icon } from '../../web/ui.tsx'
import { useLayoutEffect, useRef, useState } from 'react'
import { Plus, Search, UsersRound } from 'lucide-react'
function BotStrip({ bots }: { bots: Row[] }) {
  const { page, current, go } = useOrbit()
  const strip = useRef<HTMLDivElement>(null)
  const ordered = rankSignals(bots)
  const selected = page === 'thread' ? ordered.findIndex((row) => row.t.id === current) : -1
  useLayoutEffect(() => {
    const track = strip.current!
    function edges() {
      track.dataset.before = String(track.scrollLeft > 1)
      track.dataset.after = String(track.scrollLeft + track.clientWidth < track.scrollWidth - 1)
    }
    function reveal() {
      const face = track.children[selected] as HTMLElement | undefined
      if (face) {
        const start = face.offsetLeft - track.scrollLeft
        if (start < 12) track.scrollLeft += start - 12
        else if (start + 32 > track.clientWidth) track.scrollLeft += start + 32 - track.clientWidth
      }
      edges()
    }
    function wheel(event: WheelEvent) {
      if (event.ctrlKey || event.deltaX || !event.deltaY) return
      const before = track.scrollLeft
      track.scrollLeft += event.deltaY
      if (track.scrollLeft !== before) event.preventDefault()
    }
    if (selected < 0) track.scrollLeft = 0
    reveal()
    const observer = new ResizeObserver(reveal)
    observer.observe(track)
    track.addEventListener('scroll', edges)
    track.addEventListener('wheel', wheel, { passive: false })
    return () => {
      observer.disconnect()
      track.removeEventListener('scroll', edges)
      track.removeEventListener('wheel', wheel)
    }
  }, [selected, bots.length])
  return (
    <div className="bot-strip" role="group" aria-label="봇과 단체방" ref={strip}>
      {ordered.map(({ t, signal, status }, index) => {
        const label = [t.name, text(signal || status)].filter(Boolean).join(' · ')
        return (
          <button
            type="button"
            key={t.id}
            data-thread={t.id}
            className="plain bot-face"
            aria-current={selected === index ? 'page' : undefined}
            aria-label={label}
            title={label}
            data-signal={signal}
            onClick={() => go('thread', t.id)}
          >
            <Avatar thread={t} />
          </button>
        )
      })}
    </div>
  )
}
function Bots({ title, all, now }: SectionProps) {
  const { edit } = useOrbit()
  const [query, set] = useState<string | null>(null)
  const members = all.filter(({ t }) => t.kind !== 'project')
  const bots = members.filter(({ t }) => t.name.toLowerCase().includes(query?.trim().toLowerCase() ?? ''))
  return (
    <Pane
      id="bots"
      title={title}
      preview={members.length > 0 && <BotStrip bots={members} />}
      count={members.length}
      attention={members.filter((r) => r.signal === railState.review).length}
      working={members.filter((r) => r.status === railState.running).length}
      focus={Number(query !== null)}
      buttons={
        <>
          <Icon label="봇 검색" aria-pressed={query !== null} onClick={() => set(query === null ? '' : null)}>
            <Search />
          </Icon>
          <Icon label="새 단체방" onClick={() => edit({ kind: 'room' })}>
            <UsersRound />
          </Icon>
          <Icon label="봇 추가" onClick={() => edit({ kind: 'staff' })}>
            <Plus />
          </Icon>
        </>
      }
    >
      {query !== null && (
        <input
          autoFocus
          type="search"
          placeholder="봇 또는 단체방"
          aria-label="봇 이름 검색"
          value={query}
          onChange={(e) => set(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation()
              set(null)
            }
          }}
        />
      )}
      {bots.map((row) => (
        <RailRow key={row.t.id} row={row} now={now} bot />
      ))}
      {!bots.length && (
        <p className="rail-empty">{query ? '검색 결과가 없습니다.' : '봇을 추가해 주세요.'}</p>
      )}
    </Pane>
  )
}

export default { sidebar: { bots: Bots } } satisfies WebFacet
