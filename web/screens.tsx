import type { ReactNode } from 'react'
import { pages, type Screen } from '../shared/plugins.ts'
import type { View } from '../shared/model.ts'
import { WorkPageView } from './pages.tsx'
import { Chat } from './chat.tsx'
import { Operations, Automations } from './operations.tsx'
import { GroupPage, ProjectPage, Settings } from './projects.tsx'
import { useOrbit } from './ui.tsx'

export const labels = {
  setup: '시작 안내',
  ...Object.fromEntries(pages.map((p) => [p.id, p.title])),
} as Record<Screen | 'setup', string>
const screens: Record<Screen, (state: View, current?: string) => ReactNode> = {
  settings: () => <Settings />,
  automation: () => <Automations />,
  inbox: () => <Operations history={false} />,
  history: () => <Operations history />,
  thread: (state, id) => {
    const thread = state.threads.find((t) => t.id === id)
    return thread && <Chat thread={thread} key={thread.id} />
  },
  project: (state, id) => {
    const project = state.projects.find((p) => p.id === id)
    return project && <ProjectPage project={project} />
  },
  group: (state, id) => {
    const group = state.groups.find((g) => g.id === id)
    return group && <GroupPage group={group} />
  },
  page: (state, id) => {
    const item = state.pages?.find((p) => p.id === id)
    return item && <WorkPageView key={item.id} page={item} />
  },
}
export function Body() {
  const { state, current, page, go } = useOrbit()
  if (page === 'setup') return null
  return (
    screens[page](state, current) ?? (
      <div className="empty">
        <h2>항목을 찾을 수 없습니다.</h2>
        <button onClick={() => go('inbox')}>받은함으로</button>
      </div>
    )
  )
}
