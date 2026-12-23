import { catalog } from '../plugins/generated/catalog.ts'
import { compilePlugins, type PageAccess, type Plugin } from './plugin-host.ts'
export * from './plugin-host.ts'
export const plugins = catalog satisfies readonly Plugin[]
export const contributions = compilePlugins(plugins)
export const pages = contributions('page')
export const sections = contributions('sidebar')
export const panels = contributions('panel')
export type Screen = (typeof pages)[number]['id']
export type Panel = (typeof panels)[number]['id']
export type Section = (typeof sections)[number]['id']
export const activities = pages.filter((p) => 'activity' in p)
export const shortcuts = sections.filter((p) => 'slash' in p)
export function availablePanels(project: boolean, liveThread: boolean) {
  return panels.filter((p) => !('requires' in p) || (p.requires === 'project' ? project : liveThread))
}
export function pageTools(access: PageAccess) {
  return contributions('tool')
    .filter((t) => 'access' in t && t.access !== 'mcp')
    .filter((t) => access === 'edit' || access === t.access)
    .map((t) => t.id)
}
export function enabledTools(restricted: boolean, requested?: readonly string[]) {
  if (restricted) return []
  return contributions('tool')
    .filter((t) => !('access' in t))
    .map((t) => t.id)
    .filter((id) => !requested || requested.includes(id))
}
