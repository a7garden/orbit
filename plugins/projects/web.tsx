import type { WebFacet } from '../../web/host.ts'
import { Projects } from './tree.tsx'
import { ProjectPage, GroupPage } from './projects.tsx'
export default {
  sidebar: { projects: Projects },
  page: {
    project: {
      render: (state, id) => {
        const project = state.projects.find((p) => p.id === id)
        return project && <ProjectPage key={project.id} project={project} />
      },
    },
    group: {
      render: (state, id) => {
        const group = state.groups.find((g) => g.id === id)
        return group && <GroupPage group={group} />
      },
    },
  },
} satisfies WebFacet
