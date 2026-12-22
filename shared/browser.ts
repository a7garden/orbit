import { z } from 'zod'

const position = { x: z.number().min(0).max(1), y: z.number().min(0).max(1) }
export const browserInput = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('size'),
    width: z.int().min(300).max(1920),
    height: z.int().min(200).max(1440),
  }),
  z.strictObject({ action: z.literal('navigate'), url: z.string().max(4096) }),
  z.strictObject({ action: z.enum(['back', 'forward', 'reload', 'new', 'release', 'take']) }),
  z.strictObject({ action: z.enum(['switch', 'close']), index: z.int().min(0).max(16) }),
  z.strictObject({ action: z.literal('click'), ...position }),
  z.strictObject({
    action: z.literal('wheel'),
    ...position,
    dx: z.number().finite(),
    dy: z.number().finite(),
  }),
  z.strictObject({ action: z.literal('type'), text: z.string().max(32000) }),
  z.strictObject({
    action: z.literal('key'),
    key: z.enum([
      'Enter',
      'Tab',
      'Shift+Tab',
      'Backspace',
      'Delete',
      'ArrowUp',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
      'Escape',
      'Home',
      'End',
      'PageUp',
      'PageDown',
      'ControlOrMeta+a',
    ]),
  }),
])
export type BrowserInput = z.infer<typeof browserInput>
export type TabInfo = { title: string; url: string }
export type BrowserState = { tabs: TabInfo[]; current: number; agent: boolean; info?: string }
export const agentInput = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('inspect') }),
  z.strictObject({
    action: z.literal('click'),
    role: z.enum(['button', 'link']),
    name: z.string().min(1).max(256),
  }),
  z.strictObject({ action: z.literal('scroll'), direction: z.enum(['up', 'down']) }),
])
export type AgentInput = z.infer<typeof agentInput>
