import type { AgentFacet } from '../../server/agent-host.ts'
import { pageTool } from './tools.ts'
export default {
  tool: {
    orbit_pages: { extension: 'orbit-pages', build: (send, token) => pageTool('orbit_pages', send, token) },
    orbit_update: { extension: 'orbit-pages', build: (send, token) => pageTool('orbit_update', send, token) },
  },
} satisfies AgentFacet
