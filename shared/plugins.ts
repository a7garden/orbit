// Build-time, trusted contributions. No imports from a renderer, server or user project.
export const codingTools = ['read', 'write', 'edit', 'bash'] as const
export type CodingTool = (typeof codingTools)[number]
export const pageAccess = ['off', 'read', 'edit'] as const
export type PageAccess = (typeof pageAccess)[number]
export type PageTool = 'orbit_pages' | 'orbit_update'
type Slot =
  | {
      slot: 'page'
      title: string
      activity?: 'top' | 'bottom'
      label?: string
      shortcut?: string
      slash?: string
    }
  | { slot: 'sidebar'; title: string; slash?: string }
  | {
      slot: 'panel'
      title: string
      toolbar?: boolean
      requires?: 'project' | 'liveThread'
      retain?: boolean
      slash?: string
    }
  | { slot: 'app' }
  | { slot: 'tool'; id: CodingTool }
  | { slot: 'tool'; id: PageTool; access: Exclude<PageAccess, 'off'> }
export type Contribution = Slot & { id: string }
export type Plugin = { id: string; contributes: readonly Contribution[] }

// These act on the composer or a running turn, not on a navigation destination.
export const chatCommands = [
  'new',
  'room',
  'model',
  'usage',
  'bot',
  'automation',
  'stop',
  'help',
  'status',
] as const

export function compilePlugins<const T extends readonly Plugin[]>(plugins: T) {
  type Entry = T[number]['contributes'][number]
  const seen = new Set<string>()
  function claim(namespace: string, id: string) {
    const key = namespace + ':' + id
    const valid = namespace === 'tool' ? /^[a-z][a-z0-9_-]*$/ : /^[a-z][a-z0-9-]*$/
    if (!valid.test(id) || seen.has(key)) throw Error('Invalid or duplicate registration: ' + key)
    seen.add(key)
  }
  for (const key of chatCommands) claim('slash', key)
  const entries: Entry[] = []
  for (const plugin of plugins) {
    claim('plugin', plugin.id)
    for (const item of plugin.contributes) {
      claim(item.slot, item.id)
      if ('slash' in item && item.slash !== undefined) claim('slash', item.slash)
      if (item.slot === 'page' && item.id === 'setup') throw Error('Reserved shell route: setup')
      if (item.slot === 'page' && item.slash && !item.activity)
        throw Error('Missing navigation target: ' + item.id)
      entries.push(item)
    }
  }
  return <S extends Slot['slot']>(slot: S) =>
    entries.filter((item) => item.slot === slot) as Extract<Entry, { slot: S }>[]
}

export const plugins = [
  {
    id: 'activity',
    contributes: [
      { slot: 'page', id: 'inbox', title: '받은함', activity: 'top' },
      {
        slot: 'page',
        id: 'history',
        title: '작업 기록',
        label: '전체 작업 기록',
        activity: 'top',
        slash: 'history',
      },
    ],
  },
  { id: 'bots', contributes: [{ slot: 'sidebar', id: 'bots', title: '봇' }] },
  {
    id: 'projects',
    contributes: [
      { slot: 'sidebar', id: 'projects', title: '프로젝트' },
      { slot: 'page', id: 'project', title: '프로젝트' },
      { slot: 'page', id: 'group', title: '그룹' },
      { slot: 'page', id: 'page', title: '작업 페이지' },
    ],
  },
  {
    id: 'threads',
    contributes: [
      { slot: 'sidebar', id: 'threads', title: '스레드', slash: 'threads' },
      { slot: 'page', id: 'thread', title: '대화' },
    ],
  },
  { id: 'automation', contributes: [{ slot: 'page', id: 'automation', title: '자동화', activity: 'top' }] },
  {
    id: 'preferences',
    contributes: [
      { slot: 'page', id: 'settings', title: '설정', activity: 'bottom', shortcut: '⌘,', slash: 'settings' },
    ],
  },
  {
    id: 'inspector',
    contributes: [
      { slot: 'panel', id: 'info', title: '정보' },
      { slot: 'panel', id: 'files', title: '파일', requires: 'project' },
      { slot: 'panel', id: 'history', title: '작업 기록' },
    ],
  },
  {
    id: 'browser',
    contributes: [
      {
        slot: 'panel',
        id: 'browser',
        title: '브라우저',
        toolbar: true,
        requires: 'liveThread',
        retain: true,
        slash: 'browser',
      },
    ],
  },
  {
    id: 'terminal',
    contributes: [
      {
        slot: 'panel',
        id: 'terminal',
        title: '터미널',
        toolbar: true,
        requires: 'liveThread',
        slash: 'terminal',
      },
    ],
  },
  {
    id: 'coding',
    contributes: [{ slot: 'app', id: 'coding' }, ...codingTools.map((id) => ({ slot: 'tool' as const, id }))],
  },
  { id: 'boards', contributes: [{ slot: 'app', id: 'boards' }] },
  {
    id: 'work-pages',
    contributes: [
      { slot: 'tool', id: 'orbit_pages', access: 'read' },
      { slot: 'tool', id: 'orbit_update', access: 'edit' },
    ],
  },
] as const satisfies readonly Plugin[]
export const contributions = compilePlugins(plugins)
export const pages = contributions('page')
export const sections = contributions('sidebar')
export const panels = contributions('panel')
export type Screen = (typeof pages)[number]['id']
export type Panel = (typeof panels)[number]['id']
export type Section = (typeof sections)[number]['id']
export const activities = pages.filter((p) => 'activity' in p)
export const shortcuts = sections.filter((p) => 'slash' in p)
export function availablePanels(project: boolean, liveThread: boolean) {
  return panels.filter((p) => !('requires' in p) || (p.requires === 'project' ? project : liveThread))
}
export function pageTools(access: PageAccess) {
  return contributions('tool')
    .filter((t) => 'access' in t)
    .filter((t) => access === 'edit' || access === t.access)
    .map((t) => t.id)
}
export function enabledTools(restricted: boolean, requested?: readonly string[]) {
  if (restricted) return []
  return contributions('tool')
    .filter((t) => !('access' in t))
    .map((t) => t.id)
    .filter((id) => !requested || requested.includes(id))
}
