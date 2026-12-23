import { Clock3, History, Inbox, MessagesSquare, Settings, type LucideIcon } from 'lucide-react'
import { activities, shortcuts, availablePanels } from '../shared/plugins.ts'
import type { View } from '../shared/model.ts'
import type { useOrbit } from './ui.tsx'

type Activity = (typeof activities)[number]['id']
const icons: Record<Activity, LucideIcon> = {
  history: History,
  inbox: Inbox,
  settings: Settings,
  automation: Clock3,
}
function inboxBadge(state: View) {
  const awaiting = state.runs.filter((r) => r.phase === 'approval').length
  const pendingOffers = state.runs.reduce(
    (sum, r) => sum + (r.offers?.filter((o) => o.status === 'pending').length ?? 0),
    0,
  )
  const needsYou = awaiting + pendingOffers
  const unread = state.runs.filter((r) => r.unread).length

  return needsYou ? '확인 필요 ' + needsYou + '건' : unread ? '읽지 않은 보고 ' + unread + '건' : undefined
}
const badges: Partial<Record<Activity, (state: View) => string | undefined>> = { inbox: inboxBadge }
export const navigation = activities.map((entry) => ({
  ...entry,
  icon: icons[entry.id],
  label: 'label' in entry ? entry.label : entry.title,
  badge: badges[entry.id],
}))
type Actions = Pick<ReturnType<typeof useOrbit>, 'go' | 'showThreads'>
export function destinations({ go, showThreads }: Actions) {
  const sidebar = {
    threads: { icon: MessagesSquare, run: showThreads, commandTitle: '사이드바에서 스레드 찾기' },
  }
  return [
    ...navigation.map((item) => ({
      id: 'page:' + item.id,
      label: item.label,
      icon: item.icon,
      shortcut: 'shortcut' in item ? item.shortcut : undefined,
      slash: 'slash' in item ? item.slash : undefined,
      run: () => go(item.id),
    })),
    ...shortcuts.map((item) => ({
      id: 'sidebar:' + item.id,
      label: item.title,
      shortcut: undefined,
      slash: item.slash,
      ...sidebar[item.id],
    })),
  ]
}
export function navigationCommands(actions: Actions, liveThread: boolean, project: boolean) {
  const commands: { key: string; title: string; run: () => void }[] = destinations(actions).flatMap((d) =>
    d.slash ? [{ key: d.slash, title: 'commandTitle' in d ? d.commandTitle : d.label, run: d.run }] : [],
  )
  for (const panel of availablePanels(project, liveThread)) {
    if ('slash' in panel)
      commands.push({
        key: panel.slash,
        title: panel.title + ' 열기',
        run: () => {
          window.dispatchEvent(new CustomEvent('orbit-panel', { detail: panel.id }))
        },
      })
  }
  return commands
}
