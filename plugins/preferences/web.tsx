import type { WebFacet } from '../../web/host.ts'
import { UsagePage } from './usage.tsx'
import { ChartNoAxesColumn, Settings as Icon } from 'lucide-react'
import { Settings } from './settings.tsx'
export default {
  page: {
    usage: { icon: ChartNoAxesColumn, render: () => <UsagePage /> },
    settings: { icon: Icon, render: () => <Settings /> },
  },
} satisfies WebFacet
