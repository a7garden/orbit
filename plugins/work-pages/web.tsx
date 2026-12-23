import type { WebFacet } from '../../web/host.ts'
import { WorkPageView } from './pages.tsx'
export default {
  page: {
    page: {
      render: (state, id) => {
        const item = state.pages?.find((p) => p.id === id)
        return item && <WorkPageView key={item.id} page={item} />
      },
    },
  },
} satisfies WebFacet
