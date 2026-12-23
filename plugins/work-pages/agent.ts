import type { AgentFacet } from '../../server/agent-host.ts'
import { pageTool } from './tools.ts'
export default {
  tool: {
    orbit_pages: { extension: 'orbit-pages', build: (send) => pageTool('orbit_pages', send) },
    orbit_update: { extension: 'orbit-pages', build: (send) => pageTool('orbit_update', send) },
  },
} satisfies AgentFacet
