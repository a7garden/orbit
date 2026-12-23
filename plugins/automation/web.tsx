import type { WebFacet } from '../../web/host.ts'
import { Clock3 } from 'lucide-react'
import { Automations } from './automations.tsx'
export default { page: { automation: { icon: Clock3, render: () => <Automations /> } } } satisfies WebFacet
