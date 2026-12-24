import type { TerminalPreview } from './terminal-style.ts'

export const directions = ['Left', 'Right', 'Up', 'Down'] as const
export type PaneCommand = `pane${(typeof directions)[number]}`
export type TerminalImport = {
  styles: TerminalPreview[]
  prompt?: string
  herdr: Partial<Record<PaneCommand, string>>
  shell: 'off' | 'on' | 'flag' | 'unavailable'
}
