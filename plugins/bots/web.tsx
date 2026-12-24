import type { WebFacet } from '../../web/host.ts'
import { RailRow, type SectionProps } from '../../web/rail.tsx'
import { Pane } from '../../web/pane.tsx'
import { useOrbit, Icon } from '../../web/ui.tsx'
import { useState } from 'react'
import { Plus, Search, UsersRound } from 'lucide-react'
function Bots({ title, all, now }: SectionProps) {
  const { edit } = useOrbit()
  const [query, set] = useState<string | null>(null)
  const bots = all.filter(
    ({ t }) => t.kind !== 'project' && t.name.toLowerCase().includes(query?.trim().toLowerCase() ?? ''),
  )
  return (
    <Pane
      title={title}
      count={bots.length}
      attention={bots.filter((r) => r.status === '승인 대기').length}
      working={bots.filter((r) => r.status === '실행 중').length}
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
