import type { ServerFacet } from '../../server/thing-host.ts'
export default {
  socket: { browser: ({ browser, ws, id, manualOnly }) => browser.attach(ws, id, manualOnly) },
} satisfies ServerFacet
