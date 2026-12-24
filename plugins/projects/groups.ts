import type { Group, View } from '../../shared/model.ts'

export function trail(groups: Group[], id: string | null) {
  const byId = new Map(groups.map((g) => [g.id, g]))
  const path: Group[] = []
  let group = id ? byId.get(id) : undefined
  while (group && !path.includes(group)) {
    path.unshift(group)
    group = group.parent ? byId.get(group.parent) : undefined
  }
  return path
}
export function members(state: View, id: string) {
  return state.projects.filter((p) => trail(state.groups, p.group_id).some((g) => g.id === id))
}
