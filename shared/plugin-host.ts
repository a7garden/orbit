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
  | { slot: 'app' | 'kind' | 'socket' }
  | { slot: 'tool'; id: CodingTool }
  | { slot: 'tool'; id: 'orbit_mcp'; access: 'mcp' }
  | { slot: 'tool'; id: PageTool; access: Exclude<PageAccess, 'off'> }
export type Contribution = Slot & { id: string }
export type Plugin = {
  id: string
  version?: 1
  order?: number
  requires?: readonly string[]
  contributes: readonly Contribution[]
}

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
  dependencyOrder(plugins)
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

export function dependencyOrder(plugins: readonly Plugin[]) {
  const all = new Map<string, Plugin>()
  for (const p of plugins) {
    if (p.version !== undefined && p.version !== 1) throw Error('Unsupported plugin version: ' + p.id)
    if (all.has(p.id)) throw Error('Duplicate plugin:' + p.id)
    all.set(p.id, p)
  }
  const ordered: Plugin[] = []
  const visiting = new Set<string>(),
    done = new Set<string>()
  function visit(plugin: Plugin) {
    if (done.has(plugin.id)) return
    if (visiting.has(plugin.id))
      throw Error('Plugin dependency cycle: ' + [...visiting, plugin.id].join(' -> '))
    visiting.add(plugin.id)
    for (const id of plugin.requires ?? []) {
      const dep = all.get(id)
      if (!dep) throw Error('Missing dependency: ' + plugin.id + ' -> ' + id)
      visit(dep)
    }
    visiting.delete(plugin.id)
    done.add(plugin.id)
    ordered.push(plugin)
  }
  plugins.forEach(visit)
  return ordered
}

export type Facet<S> = { [K in keyof S]?: Record<string, S[K]> } & { activate?: () => void | (() => void) }
// A fresh instance per environment. Validate the entire graph before running startup hooks.
export function activate<S extends Partial<Record<Slot['slot'], unknown>>>(
  plugins: readonly Plugin[],
  facets: Record<string, Facet<S>>,
  required: readonly (keyof S)[],
  optional: readonly (keyof S)[] = [],
) {
  compilePlugins(plugins)
  const ordered = dependencyOrder(plugins)
  const bindings = new Map<string, unknown>()
  const slots = new Set([...required, ...optional].map(String))
  const owners = new Map(plugins.map((p) => [p.id, p]))
  for (const [id, facet] of Object.entries(facets)) {
    const plugin = owners.get(id)
    if (!plugin) throw Error('Unknown facet: ' + id)
    for (const [slot, values] of Object.entries(facet)) {
      if (slot === 'activate') continue
      if (!slots.has(slot)) throw Error('Wrong facet slot: ' + slot)
      for (const [name, value] of Object.entries(values as object)) {
        const key = slot + ':' + name
        if (
          !plugin.contributes.some((c) => c.slot === slot && c.id === name) ||
          bindings.has(key) ||
          value == null
        )
          throw Error('Invalid binding: ' + id + ' / ' + key)
        bindings.set(key, value)
      }
    }
  }
  for (const p of plugins)
    for (const c of p.contributes) {
      if (required.some((slot) => slot === c.slot) && !bindings.has(c.slot + ':' + c.id))
        throw Error('Missing binding: ' + p.id + ' / ' + c.slot + ':' + c.id)
    }
  let closed = false
  const cleanups: (() => void)[] = []
  function close() {
    if (closed) return
    closed = true
    const errors: unknown[] = []
    for (const dispose of cleanups.reverse())
      try {
        dispose()
      } catch (e) {
        errors.push(e)
      }
    bindings.clear()
    if (errors.length) throw new AggregateError(errors, 'Plugin cleanup failed')
  }
  try {
    for (const p of ordered) {
      const dispose = Object.hasOwn(facets, p.id) && facets[p.id].activate?.()
      if (dispose) cleanups.push(dispose)
    }
  } catch (error) {
    try {
      close()
    } catch (cleanup) {
      throw new AggregateError([error, cleanup], 'Plugin startup failed')
    }
    throw error
  }
  function find<K extends keyof S>(slot: K, id: string): S[K] | undefined {
    if (closed) throw Error('Plugin host closed')
    return bindings.get(String(slot) + ':' + id) as S[K] | undefined
  }
  function get<K extends keyof S>(slot: K, id: string): S[K] {
    const value = find(slot, id)
    if (value === undefined) throw Error('Unknown binding: ' + String(slot) + ':' + id)
    return value
  }
  return { get, find, close }
}
