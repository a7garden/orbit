import type { WebFacet } from '../../web/host.ts'
import { useOrbit } from '../../web/ui.tsx'
import { Editor } from './editor.tsx'

export default {
  kind: {
    records: function RecordsPage({ page }) {
      const { busy, execute } = useOrbit()
      if (page.definition.kind !== 'records') return null
      return (
        <Editor
          key={page.id + JSON.stringify(page.definition)}
          revision={page.revision}
          quick={async (action, id) => {
            await execute({
              type: 'page.apply',
              id: page.id,
              revision: page.revision,
              operation: action.id,
              input: { id },
            })
          }}
          definition={page.definition}
          links={page.references}
          items={page.items}
          busy={busy}
          save={async (values, id) =>
            !!(await execute({
              type: 'page.apply',
              id: page.id,
              revision: page.revision,
              operation: id ? 'update' : 'add',
              input: id ? { id, values } : values,
            }))
          }
        />
      )
    },
  },
} satisfies WebFacet
