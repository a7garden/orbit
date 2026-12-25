import type { ToolActivity } from '../shared/model.ts'

export function groupTools(calls: ToolActivity[]) {
  const groups: (ToolActivity & { count: number })[] = []
  for (const call of calls) {
    const last = groups.at(-1)
    if (
      last &&
      call.state !== 'active' &&
      !call.testRunner &&
      !last.testRunner &&
      last.name === call.name &&
      last.state === call.state &&
      last.sequence + last.count === call.sequence
    )
      last.count++
    else groups.push({ ...call, count: 1 })
  }
  return groups
}
