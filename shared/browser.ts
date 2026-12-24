import { z } from 'zod'

export const searchEngines = {
  google: { label: 'Google', url: 'https://www.google.com/search?q=' },
  naver: { label: '네이버', url: 'https://search.naver.com/search.naver?query=' },
  duckduckgo: { label: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=' },
  bing: { label: 'Bing', url: 'https://www.bing.com/search?q=' },
  brave: { label: 'Brave Search', url: 'https://search.brave.com/search?q=' },
}
export const searchEngine = z.enum(Object.keys(searchEngines) as (keyof typeof searchEngines)[])
export function address(value: string, engine: keyof typeof searchEngines) {
  const input = value.trim()
  if (/^https?:\/\//i.test(input)) return input
  if (/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/i.test(input)) return 'http://' + input
  if (/^[^\s/:]+\.[^\s/:]+(?::\d+)?(?:\/|$)/u.test(input)) return 'https://' + input
  return searchEngines[engine].url + encodeURIComponent(input)
}
const position = { x: z.number().min(0).max(1), y: z.number().min(0).max(1) }
export const browserInput = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('manual'), enabled: z.boolean() }),
  z.strictObject({
    action: z.literal('size'),
    width: z.int().min(300).max(1920),
    height: z.int().min(200).max(1440),
  }),
  z.strictObject({ action: z.literal('find'), query: z.string().min(1).max(180), previous: z.boolean() }),
  z.strictObject({ action: z.literal('background'), url: z.string().max(4096) }),
  z.strictObject({
    action: z.literal('navigate'),
    url: z.string().max(4096),
    initial: z.boolean().optional(),
  }),
  z.strictObject({ action: z.enum(['back', 'forward', 'reload', 'new']) }),
  z.strictObject({ action: z.enum(['switch', 'close']), index: z.int().min(0).max(16) }),
  z.strictObject({ action: z.literal('click'), ...position }),
  z.strictObject({ action: z.literal('pick'), ...position, request: z.uuid() }),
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
export type BrowserState = {
  canPick?: boolean
  picked?: { request: string; path: string }
  manual?: boolean
  tabs: TabInfo[]
  current: number
  info?: string
}
const control = {
  role: z.enum(['button', 'link', 'tab', 'checkbox', 'radio']),
  name: z.string().min(1).max(256),
}
export const profileLabels = {
  private: '이 대화 전용',
  work: '업무용',
  research: '조사용',
  preview: '개발 미리보기',
}
export const profileName = z.enum(['private', 'work', 'research', 'preview'])
export type ProfileName = z.infer<typeof profileName>
export const agentInput = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('open'), url: z.url({ protocol: /^https?$/ }).max(3500) }),
  z.strictObject({ action: z.literal('inspect') }),
  z.strictObject({ action: z.literal('click'), ...control }),
  z.strictObject({ action: z.literal('wait'), ...control }),
  z.strictObject({ action: z.literal('scroll'), direction: z.enum(['up', 'down']) }),
])
export type AgentInput = z.infer<typeof agentInput>
