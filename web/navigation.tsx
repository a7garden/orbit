import { MessagesSquare } from 'lucide-react'
import { activities, shortcuts, availablePanels } from '../shared/plugins.ts'
import { webHost } from './host.ts'
import type { useOrbit } from './ui.tsx'
export function navigation() {
  return activities.map((entry) => {
    const { icon, badge } = webHost.get('page', entry.id)
    return { ...entry, icon: icon!, label: 'label' in entry ? entry.label : entry.title, badge }
  })
}
type Actions = Pick<ReturnType<typeof useOrbit>, 'go' | 'showThreads'>
export function destinations({ go, showThreads }: Actions) {
  const sidebar = {
    threads: { icon: MessagesSquare, run: showThreads, commandTitle: '사이드바에서 스레드 찾기' },
  }
  return [
    ...navigation().map((item) => ({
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
