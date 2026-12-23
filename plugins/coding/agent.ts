import { CodingTools } from '@earendil-works/pi-durable/tools'
import type { AgentFacet } from '../../server/agent-host.ts'
export default {
  tool: Object.fromEntries(
    (CodingTools.tools ?? []).map((tool) => [tool.name, { extension: CodingTools.name, build: () => tool }]),
  ),
} satisfies AgentFacet
