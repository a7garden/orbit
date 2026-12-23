import type { Registry, ToolRegistration } from '@earendil-works/pi-durable'
import { activate, plugins, type Facet } from '../shared/plugins.ts'
import type { PageCall } from './page-bridge.ts'
import facets from '../plugins/generated/agent.ts'

type Slots = {
  tool: { extension: string; build: (send: (call: PageCall) => void, token: string) => ToolRegistration }
}
export type AgentFacet = Facet<Slots>
const host = activate<Slots>(plugins, facets, ['tool'])

process.once('exit', () => host.close())
// The parent grants names; a facet cannot register additional tools alongside an allowed one.
export function installAgentTools(
  registry: Registry,
  granted: readonly string[],
  send: (call: PageCall) => void,
  token: string,
) {
  const groups = new Map<string, ToolRegistration[]>()
  for (const id of new Set(granted)) {
    const { extension, build } = host.get('tool', id)
    const tool = build(send, token)
    if (tool.name !== id) throw Error('Mismatched tool: ' + id)
    const group = groups.get(extension) ?? []
    group.push(tool)
    groups.set(extension, group)
  }
  for (const [name, tools] of groups) registry.install({ name, tools })
}
