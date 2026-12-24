import { z } from 'zod'
export function terminalCopy(text: string, trim: boolean) {
  if (!trim) return text
  const lines = text.split(/\r?\n/)
  const prefixes = lines.filter((line) => line.trim()).map((line) => line.match(/^[ \t]*/)?.[0] ?? '')
  let common = prefixes[0] ?? ''
  for (const p of prefixes) while (!p.startsWith(common)) common = common.slice(0, -1)
  return lines.map((line) => (line.startsWith(common) ? line.slice(common.length) : line)).join('\n')
}
const color = z.string().regex(/^#[0-9a-f]{6}$/i)
export const ansiNames = [
  'black',
  'red',
  'green',
  'yellow',
  'blue',
  'magenta',
  'cyan',
  'white',
  'brightBlack',
  'brightRed',
  'brightGreen',
  'brightYellow',
  'brightBlue',
  'brightMagenta',
  'brightCyan',
  'brightWhite',
] as const
export const terminalStyle = z.strictObject({
  ansi: z.partialRecord(z.enum(ansiNames), color).optional(),
  font: z
    .string()
    .trim()
    .min(1)
    .max(96)
    .regex(/^[\p{L}\p{N} ._-]+$/u),
  size: z.number().int().min(9).max(30),
  background: color,
  foreground: color,
  cursor: color,
  shape: z.enum(['block', 'bar', 'underline']),
  scrollback: z.number().int().min(100).max(50000),
})
export type TerminalStyle = z.infer<typeof terminalStyle>
export const terminalDefault: TerminalStyle = {
  font: 'Menlo',
  size: 14,
  background: '#141517',
  foreground: '#edeeef',
  cursor: '#f7f7f3',
  shape: 'block',
  scrollback: 3000,
}
export type TerminalPreview = { source: string; style: Partial<TerminalStyle>; theme?: string }
