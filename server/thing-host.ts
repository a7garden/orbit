import { z } from 'zod'
import type { DatabaseSync } from 'node:sqlite'
import type { AppView, Command, ProjectApp, WorkPage } from '../shared/model.ts'
import { activate, contributions, plugins, type Facet } from '../shared/plugins.ts'
import { contracts } from '../plugins/generated/contract.ts'
import facets from '../plugins/generated/server.ts'

type Action = AppView['definition']
type Source = { db: DatabaseSync; project: string; page?: WorkPage; items: AppView['items'] }
type Change = Extract<Command, { type: 'page.item' | 'page.drop' }>
type Items = AppView['items']
export type Kind = {
  initial?: (definition: Action) => Items
  operations?: Record<string, import('./operation.ts').Operation>
  operationsFor?: (definition: Action) => Record<string, import('./operation.ts').Operation>
  live: boolean
  read: (source: Source, definition: Action) => AppView['items']
  listError?: string
  change?: (items: AppView['items'], definition: Action, command: Change) => void
  prompt?: (appName: string, definition: Action, input?: string) => string
}
type Slots = {
  kind: Kind
  app: ProjectApp
  socket: (context: {
    ws: import('ws').WebSocket
    lease?: import('./terminal-lease.ts').TerminalLease
    id: string
    port: number
    manualOnly: boolean
    shellFolder?: string
    agentArgv?: string[]
    browser: import('./browser.ts').BrowserManager
  }) => Promise<void>
}
export type ServerFacet = Facet<Slots>

const saved = z.array(z.record(z.string(), z.json()))
export function state(items: unknown) {
  return saved.parse(items)
}
for (const plugin of plugins) {
  const declared: string[] = plugin.contributes
    .filter((entry) => entry.slot === 'kind')
    .map((entry) => entry.id)
  const actual = contracts
    .filter((entry) => entry.owner === plugin.id)
    .map((entry) => entry.schema.shape.kind.value)
  if (
    new Set(actual).size !== actual.length ||
    declared.length !== actual.length ||
    actual.some((id) => !declared.includes(id))
  )
    throw Error('Thing kind contracts and manifest disagree: ' + plugin.id)
}
export const serverHost = activate<Slots>(plugins, facets, ['kind', 'app', 'socket'])
for (const { id } of contributions('kind')) {
  for (const [name, op] of Object.entries(serverHost.get('kind', id).operations ?? {})) {
    if (!/^[a-z][a-z0-9-]{0,47}$/.test(name) || (op.access === 'edit' && !op.description.trim()))
      throw Error('Invalid operation: ' + id + ':' + name)
  }
}
export function operationsFor(definition: Action) {
  const provider = serverHost.get('kind', definition.kind)
  return provider.operationsFor?.(definition) ?? provider.operations ?? {}
}
export const builtins = contributions('app').map(({ id }) => {
  const app = serverHost.get('app', id)
  if (app.id !== id) throw Error('Mismatched built-in app: ' + id)
  return app
})
export function appView(source: Source, definition: Action): AppView {
  const provider = serverHost.get('kind', definition.kind)
  return { definition, live: provider.live, items: provider.read(source, definition) }
}
