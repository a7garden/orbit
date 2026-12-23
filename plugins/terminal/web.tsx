import type { WebFacet } from '../../web/host.ts'
import { SquareTerminal } from 'lucide-react'
import { lazy, Suspense } from 'react'
const Console = lazy(() => import('./console.tsx'))
export default {
  panel: {
    terminal: {
      icon: SquareTerminal,
      render: ({ thread }) =>
        thread && (
          <Suspense fallback={null}>
            <Console id={thread.id} />
          </Suspense>
        ),
    },
  },
} satisfies WebFacet
