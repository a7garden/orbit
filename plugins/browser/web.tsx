import type { WebFacet } from '../../web/host.ts'
import { Globe } from 'lucide-react'
import { Browser } from './browser.tsx'
export default {
  panel: {
    browser: {
      icon: Globe,
      render: ({ thread, close }) =>
        thread && <Browser manualOnly={thread.kind === 'room'} thread={thread.id} close={close} />,
    },
  },
} satisfies WebFacet
