import { engineNames, forThread } from './preferences.ts'
import type { View } from './model.ts'

export type ToolTab = 'browser' | 'terminal' | 'shell'
export type Destination = { tool?: ToolTab; page: 'project' | 'page' | 'thread'; id: string; label: string }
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
  | { type: 'drop'; key: string; anchor: string; edge: Edge }
  | { type: 'swap' | 'join' | 'reset' }
  | { type: 'resize'; ratio: number }

export const address = (target: Pick<Destination, 'page' | 'id' | 'tool'>) =>
  target.page + '/' + target.id + (target.tool ? '/' + target.tool : '')
export function destinations(state: View, project: string) {
  const all: Destination[] = [{ page: 'project', id: project, label: project }]
  for (const p of state.pages ?? [])
    if (p.project === project) all.push({ page: 'page', id: p.id, label: p.name })
  for (const t of state.threads)
    if (t.project === project && !t.archived) all.push({ page: 'thread', id: t.id, label: t.name })
  return new Map(all.map((t) => [address(t), t]))
}
export type WindowTarget = Destination & { project: string }
export function windowTargets(state: View) {
  const targets = new Map<string, WindowTarget>()
  const add = (t: WindowTarget) => targets.set(address(t), t)
  const ids = new Set(state.projects.map((p) => p.id))
  for (const id of ids) add({ page: 'project', id, label: id, project: id })
  for (const p of state.pages ?? [])
    if (ids.has(p.project)) add({ page: 'page', id: p.id, label: p.name, project: p.project })
  for (const t of state.threads)
    if (!t.archived && (!t.project || ids.has(t.project))) {
      const destination = { page: 'thread' as const, id: t.id, label: t.name, project: t.project ?? '' }
      add(destination)
      if (t.kind === 'project' && t.project) {
        const engine = forThread(state, t).engine
        const terminal = engine === 'orbit' ? '대화 터미널' : engineNames[engine]
        add({ ...destination, tool: 'terminal', label: terminal + ' · ' + t.name })
        add({ ...destination, tool: 'shell', label: '터미널 · ' + t.name })
        add({ ...destination, tool: 'browser', label: '브라우저 · ' + t.name })
      }
    }
  return targets
}

// One tab order for the window. Split panes never cross a project boundary.
// Older installs kept their open tabs only in individual project layouts.
export function windowLayout(
  raw: unknown,
  targets: ReadonlyMap<string, WindowTarget>,
  here: string,
  saved: unknown,
) {
  const tabs = unique(raw, targets)
  const project = targets.get(here)?.project
  const local = new Map([...targets].filter(([, t]) => t.project === project))
  if (!project) {
    if (local.has(here) && !tabs.includes(here)) tabs.push(here)
    return { tabs, local, layout: undefined }
  }
  const previous = restore(saved, local, here)
  const migrated =
    typeof saved === 'object' && saved !== null && 'windowTabs' in saved && saved.windowTabs === true
  for (const key of migrated ? [here] : previous.tabs) if (!tabs.includes(key)) tabs.push(key)
  const layout = restore({ ...previous, tabs: tabs.filter((k) => local.has(k)) }, local, here)
  return { tabs, local, layout }
}

// Re-enter only an open tab belonging to this project. A stale saved split
// must not reopen a closed tab or navigate across a project boundary.
export function projectResume(
  project: string,
  targets: ReadonlyMap<string, WindowTarget>,
  order: unknown,
  saved: unknown,
) {
  const tabs = unique(order, targets).filter((k) => targets.get(k)?.project === project)
  const focus = saved && typeof saved === 'object' && 'focus' in saved ? saved.focus : undefined
  const key = typeof focus === 'string' && tabs.includes(focus) ? focus : tabs.at(-1)
  return targets.get(key ?? 'project/' + project)
}

export function moveTab(tabs: string[], key: string, before: string | null) {
  if (!tabs.includes(key) || key === before) return tabs
  const moved = tabs.filter((k) => k !== key)
  moved.splice(before && moved.includes(before) ? moved.indexOf(before) : moved.length, 0, key)
  return moved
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
export type Edge = 'left' | 'right' | 'top' | 'bottom'
export function dropEdge(x: number, y: number, narrow: boolean): Edge {
  if (!narrow && Math.min(x, 1 - x) < Math.min(y, 1 - y)) return x < 0.5 ? 'left' : 'right'
  return y < 0.5 ? 'top' : 'bottom'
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
      return { ...previous, tabs: moveTab(tabs, action.key, action.before) }
    }
    case 'drop': {
      const { key, anchor, edge } = action
      if (
        !tabs.includes(key) ||
        (!visible.includes(anchor) && (!visible.includes(key) || !tabs.includes(anchor))) ||
        key === anchor
      )
        return previous
      return {
        ...previous,
        focus: key,
        axis: edge === 'left' || edge === 'right' ? 'columns' : 'rows',
        visible: edge === 'left' || edge === 'top' ? [key, anchor] : [anchor, key],
        ratio: 50,
      }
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
