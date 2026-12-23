import type { View } from './model.ts'

export type Destination = { page: 'project' | 'page' | 'thread'; id: string; label: string }
export type Layout = {
  tabs: string[]
  visible: string[]
  focus: string
  axis: 'columns' | 'rows'
  ratio: number
}
export type LayoutAction =
  | { type: 'open' | 'close'; key: string }
  | { type: 'move'; key: string; before: string | null }
  | { type: 'split'; key?: string; axis: Layout['axis'] }
  | { type: 'swap' | 'join' | 'reset' }
  | { type: 'resize'; ratio: number }

export const address = (target: Pick<Destination, 'page' | 'id'>) => target.page + '/' + target.id
export function destinations(state: View, project: string) {
  const all: Destination[] = [{ page: 'project', id: project, label: project }]
  for (const p of state.pages ?? [])
    if (p.project === project) all.push({ page: 'page', id: p.id, label: p.name })
  for (const t of state.threads)
    if (t.project === project && !t.archived) all.push({ page: 'thread', id: t.id, label: t.name })
  return new Map(all.map((t) => [address(t), t]))
}
const clamp = (value: number) => (Number.isFinite(value) ? Math.max(25, Math.min(75, Math.round(value))) : 50)
const unique = (keys: unknown, allowed: ReadonlyMap<string, unknown>) =>
  Array.isArray(keys)
    ? [...new Set(keys.filter((k): k is string => typeof k === 'string' && allowed.has(k)))]
    : []

// Storage is local and untrusted. Never derive a route or project from a saved label or URL.
export function restore(raw: unknown, allowed: ReadonlyMap<string, unknown>, current: string): Layout {
  const candidate = (raw && typeof raw === 'object' ? raw : {}) as Partial<Layout>
  const tabs = unique(candidate.tabs, allowed)
  const visible = unique(candidate.visible, allowed)
    .filter((key) => tabs.includes(key))
    .slice(0, 2)
  if (!tabs.includes(current)) tabs.push(current)
  if (!visible.includes(current)) {
    const index = candidate.focus ? visible.indexOf(candidate.focus) : -1
    visible[Math.max(0, index)] = current
  }
  return {
    tabs,
    visible,
    focus: current,
    axis: candidate.axis === 'rows' ? 'rows' : 'columns',
    ratio: clamp(candidate.ratio ?? 50),
  }
}
export function arrange(previous: Layout, action: LayoutAction): Layout {
  const { focus, tabs, visible } = previous
  switch (action.type) {
    case 'open':
      return {
        ...previous,
        focus: action.key,
        tabs: tabs.includes(action.key) ? tabs : [...tabs, action.key],
        visible: visible.includes(action.key) ? visible : visible.map((k) => (k === focus ? action.key : k)),
      }
    case 'close': {
      const kept = tabs.filter((k) => k !== action.key)
      if (!kept.length) return previous
      const other = visible.filter((k) => k !== action.key)
      const next = other[0] ?? kept[Math.min(tabs.indexOf(action.key), kept.length - 1)]
      return {
        ...previous,
        tabs: kept,
        visible: other.length ? other : [next],
        focus: focus === action.key ? next : focus,
      }
    }
    case 'move': {
      if (!tabs.includes(action.key) || action.key === action.before) return previous
      const moved = tabs.filter((k) => k !== action.key)
      moved.splice(
        action.before && moved.includes(action.before) ? moved.indexOf(action.before) : moved.length,
        0,
        action.key,
      )
      return { ...previous, tabs: moved }
    }
    case 'split': {
      const other = action.key ?? visible.find((k) => k !== focus) ?? tabs.findLast((k) => k !== focus)
      if (!other || other === focus) return previous
      return {
        ...previous,
        tabs: tabs.includes(other) ? tabs : [...tabs, other],
        visible: visible.includes(other) ? visible : [focus, other],
        axis: action.axis,
      }
    }
    case 'swap':
      return { ...previous, visible: [...visible].reverse() }
    case 'join':
      return { ...previous, visible: [focus] }
    case 'resize':
      return { ...previous, ratio: clamp(action.ratio) }
    case 'reset':
      return { focus, tabs: [focus], visible: [focus], axis: 'columns', ratio: 50 }
  }
}
