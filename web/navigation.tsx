import { Blocks, MessagesSquare, Smartphone } from 'lucide-react'
import { activities, shortcuts, availablePanels } from '../shared/plugins.ts'
import { webHost } from './host.ts'
import type { useOrbit } from './ui.tsx'
export function navigation() {
  return activities.map((entry) => {
    const { icon, badge } = webHost.get('page', entry.id)
    return { ...entry, icon: icon!, label: 'label' in entry ? entry.label : entry.title, badge }
  })
}
export const railLinks = [
  { id: 'plugins', label: '프로젝트 앱', icon: Blocks },
  { id: 'connection', label: '연결 및 기기', icon: Smartphone },
] as const
export function railVisible(id: string, hidden: Record<string, boolean>) {
  return !(hidden['nav:' + id] ?? railLinks.some((link) => link.id === id))
}

export function railChoices() {
  return [...navigation().filter((item) => item.id !== 'inbox' && item.id !== 'settings'), ...railLinks]
}

type Actions = Pick<ReturnType<typeof useOrbit>, 'go' | 'showThreads'>
export function destinations({ go, showThreads }: Actions) {
  const sidebar = {
    threads: { icon: MessagesSquare, run: showThreads, commandTitle: '열린 대화 찾기' },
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
