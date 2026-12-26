import { z } from 'zod'
// Build-time, trusted contributions. No imports from a renderer, server or user project.
export const codingTools = ['read', 'write', 'edit', 'bash'] as const
export type CodingTool = (typeof codingTools)[number]
export const pageAccess = ['off', 'read', 'edit'] as const
export type PageAccess = (typeof pageAccess)[number]
export type PageTool = 'orbit_pages' | 'orbit_update'
// One schema for the source generator, TypeScript and host validation. A misspelled
// capability must not silently create a contribution that no facet will ever see.
const id = z.string().regex(/^[a-z][a-z0-9-]*$/)
const title = z.string().trim().min(1).max(100)
const nav = { id, title, slash: id.optional() }
const contribution = z.union([
  z.strictObject({
    slot: z.literal('page'),
    ...nav,
    activity: z.enum(['top', 'bottom']).optional(),
    label: title.optional(),
    shortcut: title.optional(),
  }),
  z.strictObject({ slot: z.literal('sidebar'), ...nav }),
  z.strictObject({
    slot: z.literal('panel'),
    ...nav,
    toolbar: z.boolean().optional(),
    retain: z.boolean().optional(),
    requires: z.enum(['project', 'liveThread']).optional(),
  }),
  z.strictObject({ slot: z.literal('visual'), id, title }),
  z.strictObject({ slot: z.enum(['app', 'kind', 'socket']), id }),
  z.strictObject({ slot: z.literal('tool'), id: z.enum(codingTools) }),
  z.strictObject({ slot: z.literal('tool'), id: z.literal('orbit_mcp'), access: z.literal('mcp') }),
  z.strictObject({ slot: z.literal('tool'), id: z.literal('orbit_pages'), access: z.literal('read') }),
  z.strictObject({ slot: z.literal('tool'), id: z.literal('orbit_update'), access: z.literal('edit') }),
])
export type Contribution = z.infer<typeof contribution>
type Slot = Contribution
export type Plugin = {
  id: string
  version?: 1
  order?: number
  requires?: readonly string[]
  contributes: readonly Contribution[]
}

const manifest = z.strictObject({
  id,
  version: z.literal(1).optional(),
  order: z.int().optional(),
  requires: z
    .array(id)
    .refine((list) => new Set(list).size === list.length)
    .optional(),
  contributes: z.array(contribution),
})

export function validateManifest(value: unknown) {
  const result = manifest.safeParse(value)
  if (!result.success) {
    const name = typeof value === 'object' && value && 'id' in value ? String(value.id) : '?'
    throw Error('Invalid plugin manifest: ' + name + ' / ' + result.error.issues[0].path.join('.'))
  }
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
  plugins.forEach(validateManifest)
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
