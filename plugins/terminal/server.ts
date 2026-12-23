import type { ServerFacet } from '../../server/thing-host.ts'
import { attachConsole } from './console.ts'
export default {
  socket: { console: ({ ws, id, port }) => attachConsole(ws, id, port) },
} satisfies ServerFacet
