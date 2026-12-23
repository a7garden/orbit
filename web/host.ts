import type { ReactNode, ComponentType } from 'react'
import type { LucideIcon } from 'lucide-react'
import type { PageContent, Thread, Project, View } from '../shared/model.ts'
import { activate, plugins, activities, type Facet, type Panel } from '../shared/plugins.ts'
import type { SectionProps } from './rail.tsx'
import facets from '../plugins/generated/web.ts'

export type Target = { thread?: Thread; project?: Project }
type PanelProps = Target & { select: (id: Panel) => void; close: () => void }
type Slots = {
  page: {
    render: (state: View, id?: string) => ReactNode
    icon?: LucideIcon
    badge?: (state: View) => string | undefined
  }
  sidebar: ComponentType<SectionProps>
  panel: { icon: LucideIcon; render: (props: PanelProps) => ReactNode }
  kind: ComponentType<{ page: PageContent }>
}
export type WebFacet = Facet<Slots>
export const webHost = activate<Slots>(plugins, facets, ['page', 'sidebar', 'panel'], ['kind'])
if (import.meta.hot) import.meta.hot.dispose(() => webHost.close())
for (const { id } of activities)
  if (!webHost.get('page', id).icon) throw Error('Missing activity icon: ' + id)
