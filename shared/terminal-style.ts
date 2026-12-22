import { z } from 'zod'
const color = z.string().regex(/^#[0-9a-f]{6}$/i)
export const terminalStyle = z.strictObject({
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
