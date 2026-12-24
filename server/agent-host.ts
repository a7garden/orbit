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
  permit?: (name: string, input: object) => Promise<boolean>,
) {
  const groups = new Map<string, ToolRegistration[]>()
  for (const id of new Set(granted)) {
    const { extension, build } = host.get('tool', id)
    const tool = build(send, token)
    if (tool.name !== id) throw Error('Mismatched tool: ' + id)
    const group = groups.get(extension) ?? []
    group.push(
      !permit
        ? tool
        : {
            ...tool,
            async execute(args, api, ctx) {
              if (!args || typeof args !== 'object' || !(await permit(id, args)))
                throw Error('사용자가 요청을 거절했거나 승인 시간이 만료되었습니다.')
              return tool.execute(args, api, ctx)
            },
          },
    )
    groups.set(extension, group)
  }
  for (const [name, tools] of groups) registry.install({ name, tools })
}
