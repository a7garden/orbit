import { Bell, Layers3, Inbox } from 'lucide-react'
import { RailChoices } from './rail-choices.tsx'
import { navigation, railLinks, railVisible } from './navigation.tsx'
import { useDevice } from './preferences.ts'
import { Icon, useOrbit, type Page } from './ui.tsx'
import { active, phaseLabels } from '../shared/model.ts'

export const ACTIVITY_WIDTH = 40
export type ListMode = 'workspaces' | 'activity'
export function railPage(page: Page) {
  return (
    page === 'history' ||
    page === 'automation' ||
    page === 'usage' ||
    page === 'artifacts' ||
    page === 'skills'
  )
}
export function ActivityBar({
  mode,
  open,
  select,
}: {
  mode: ListMode
  open: boolean
  select: (mode: ListMode) => void
}) {
  const { state, page, go, closeSettings } = useOrbit()
  const { hidden } = useDevice()
  const items = navigation().filter(
    (item) => item.id === 'settings' || item.id === 'inbox' || railVisible(item.id, hidden),
  )
  function list(id: ListMode, label: string, notice?: string) {
    const active = mode === id && page !== 'settings' && !railPage(page)
    return (
      <Icon
        key={id}
        label={notice ? label + ' · ' + notice : label}
        aria-controls={page === 'settings' ? undefined : 'workspace-list-region'}
        aria-pressed={active}
        aria-expanded={active && open}
        onClick={() => select(id)}
      >
        {id === 'workspaces' ? <Layers3 /> : <Bell />}
        {notice && <span className="activity-dot" data-urgent={notice.includes('확인 필요')} />}
      </Icon>
    )
  }
  function itemButton(item: ReturnType<typeof navigation>[number]) {
    const { id, label, icon: Symbol, badge } = item
    if (id === 'inbox') return list('activity', '활동', badge?.(state))
    const shortcut = 'shortcut' in item ? item.shortcut : undefined
    return (
      <Icon
        key={id}
        label={shortcut ? label + ' (' + shortcut + ')' : label}
        aria-current={page === id ? 'page' : undefined}
        onClick={() => (id === 'settings' && page === 'settings' ? closeSettings?.() : go(id))}
      >
        <Symbol />
      </Icon>
    )
  }
  return (
    <nav
      className="activity-bar"
      aria-label="액티비티 바"
      onKeyDown={(e) => {
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
        if ((e.target as Element).closest('[role="menu"]')) return
        const buttons = [...e.currentTarget.querySelectorAll<HTMLButtonElement>(':scope > div > button')]
        const index = buttons.indexOf(e.target as HTMLButtonElement)
        const next =
          e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? buttons.length - 1
              : (index + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
        e.preventDefault()
        buttons[next]?.focus()
      }}
    >
      <div>
        {list('workspaces', '작업 영역')}
        {items.filter((i) => i.activity === 'top').map(itemButton)}
        {railLinks
          .filter((link) => railVisible(link.id, hidden))
          .map(({ id, label, icon: Symbol }) => (
            <Icon key={id} label={label} onClick={() => go('settings', id)}>
              <Symbol />
            </Icon>
          ))}
        <RailChoices />
      </div>
      <div>{items.filter((i) => i.activity === 'bottom').map(itemButton)}</div>
    </nav>
  )
}

export function ActivityList() {
  const { state, go, edit, page } = useOrbit()
  const { hidden } = useDevice()
  const threads = new Map(
    state.threads
      .filter((t) => !t.archived && (!t.project || !hidden['project:' + t.project]))
      .map((t) => [t.id, t]),
  )
  const groups = ['확인 필요', '읽지 않음', '진행 중'].map((title) => ({
    title,
    items: [] as typeof state.runs,
  }))
  for (const run of state.runs) {
    if (!threads.has(run.thread)) continue
    const group =
      run.phase === 'approval' || run.offers?.some((o) => o.status === 'pending')
        ? 0
        : run.unread
          ? 1
          : active(run.phase) || run.phase === 'queued'
            ? 2
            : -1
    if (group >= 0) groups[group].items.push(run)
  }
  return (
    <>
      <button
        className="nav activity-inbox"
        aria-current={page === 'inbox' ? 'page' : undefined}
        onClick={() => go('inbox')}
      >
        <Inbox />
        받은함 열기
      </button>
      {groups.map(
        ({ title, items }) =>
          items.length > 0 && (
            <section className="activity-group" key={title}>
              <h3>
                {title} <span>{items.length}</span>
              </h3>
              {items
                .sort((a, b) => b.created - a.created)
                .map((run) => (
                  <button
                    className="nav"
                    key={run.id}
                    onClick={() => {
                      if (run.offers?.some((o) => o.status === 'pending')) go('thread', run.thread)
                      else edit({ kind: 'run', id: run.id })
                    }}
                  >
                    <span className="truncate">{threads.get(run.thread)?.name}</span>
                    <small>{phaseLabels[run.phase]}</small>
                    <span className="truncate">{run.title || run.prompt}</span>
                  </button>
                ))}
            </section>
          ),
      )}
      {groups.every((group) => !group.items.length) && <p className="rail-empty">새 활동이 없습니다.</p>}
    </>
  )
}
