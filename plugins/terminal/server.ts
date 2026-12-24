import type { ServerFacet } from '../../server/thing-host.ts'
import { attachConsole } from './console.ts'
export default {
  socket: {
    console: ({ ws, lease, id, port, shellFolder, agentArgv }) =>
      attachConsole(lease ?? ws, id, port, shellFolder, agentArgv),
  },
} satisfies ServerFacet
