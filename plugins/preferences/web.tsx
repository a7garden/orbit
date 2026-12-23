import type { WebFacet } from '../../web/host.ts'
import { Settings as Icon } from 'lucide-react'
import { Settings } from './settings.tsx'
export default { page: { settings: { icon: Icon, render: () => <Settings /> } } } satisfies WebFacet
