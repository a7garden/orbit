import { useSyncExternalStore } from 'react'
import { z } from 'zod'
import { searchEngine } from '../shared/browser.ts'
import type { Surface } from '../shared/preferences.ts'

export const commands = {
  previousTab: ['이전 탭', 'Mod+Shift+['],
  nextTab: ['다음 탭', 'Mod+Shift+]'],
  paneLeft: ['왼쪽 분할 창으로 이동', ''],
  paneRight: ['오른쪽 분할 창으로 이동', ''],
  paneUp: ['위쪽 분할 창으로 이동', ''],
  paneDown: ['아래쪽 분할 창으로 이동', ''],
  quick: ['빠른 명령 메뉴 전환', 'Mod+Shift+P'],
  dashboard: ['봇 실행 현황', 'Mod+Shift+D'],
  newTerminal: ['새 터미널 세션', 'Mod+Shift+Y'],
  sidebar: ['사이드바 전환', 'Mod+Shift+S'],
  switch: ['빠른 이동', 'Mod+K'],
  settings: ['설정 열기', 'Mod+,'],
  panel: ['우측 패널 전환', 'Mod+J'],
  find: ['현재 대화·설정 검색', 'Mod+F'],
  search: ['전체 검색', 'Mod+Shift+F'],
  surface: ['채팅·터미널 전환', 'Mod+Shift+J'],
  session: ['새 대화', 'Mod+Shift+O'],
  browser: ['브라우저 열기', 'Mod+Shift+B'],
} as const
export type Shortcut = keyof typeof commands
export const keyLabel = (value: string) =>
  !value
    ? '미지정'
    : value
        .replace('ArrowLeft', '←')
        .replace('ArrowRight', '→')
        .replace('ArrowUp', '↑')
        .replace('ArrowDown', '↓')
        .replace('Mod+', /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl+')
        .replace('Shift+', '⇧')
        .replace('Alt+', '⌥')
export const eventNames = {
  approval: '승인 요청',
  failed: '작업 실패',
  done: '작업 완료',
  uncertain: '확인이 필요한 작업',
  automation: '자동화 완료',
  automationError: '자동화 실패',
  limit: '사용 한도 도달',
  offline: '호스트 연결 끊김',
  storage: '디스크 공간·백업 경고',
} as const
export type AlertKind = keyof typeof eventNames
const flags = z.record(z.string(), z.boolean())
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const http = z
  .url({ protocol: /^https?$/ })
  .max(2048)
  .refine((v) => !new URL(v).username && !new URL(v).password)
const preferenceSchema = z.object({
  quotaMode: z.enum(['left', 'used', 'hidden']).default('left'),
  shortTokens: z.boolean().default(false),
  deferReload: z.boolean().default(false),
  restore: z.boolean().default(true),
  confirmClose: z.boolean().default(true),
  zoom: z.number().min(0.8).max(1.3).default(1),
  uiFont: z.enum(['system', 'serif', 'mono']).default('system'),
  font: z.enum(['system', 'serif', 'mono']).default('system'),
  size: z.int().min(12).max(24).default(15),
  codeSize: z.int().min(11).max(22).default(13),
  leading: z.number().min(1.3).max(2.1).default(1.65),
  width: z.int().min(540).max(1200).default(736),
  contrast: z.boolean().default(false),
  reduce: z.boolean().default(false),
  dense: z.boolean().default(false),
  hidden: flags.default({}),
  enter: z.boolean().default(true),
  follow: z.enum(['bottom', 'always', 'never']).default('bottom'),
  jump: z.boolean().default(true),
  spell: z.boolean().default(true),
  tools: z.boolean().default(true),
  suggestions: z.boolean().default(true),
  alerts: z.boolean().default(false),
  backgroundAlerts: z.boolean().default(false),
  muteHidden: z.boolean().default(false),
  focusMute: z.boolean().default(true),
  quiet: z.boolean().default(false),
  quietFrom: time.default('22:00'),
  quietTo: time.default('08:00'),
  sound: z.boolean().default(false),
  preview: z.boolean().default(false),
  badge: z.boolean().default(true),
  muted: flags.default({}),
  events: flags.default({}),
  bindings: z.record(z.string(), z.string().max(50)).default({}),
  shellDefault: z.boolean().default(false),
  terminalKeys: z.boolean().default(true),
  templates: z
    .array(z.object({ name: z.string().min(1).max(36), text: z.string().min(1).max(6000) }))
    .max(50)
    .default([]),
  home: z.union([z.literal(''), http]).default(''),
  engine: searchEngine.default('google'),
  backgroundLink: z.boolean().default(false),
  links: z.enum(['external', 'orbit', 'ask']).default('ask'),
  browserZoom: z.number().min(0.5).max(2).default(1),
  copySelect: z.boolean().default(false),
  trimCopy: z.boolean().default(false),
  contextPaste: z.boolean().default(false),
  terminalLeading: z.number().min(1).max(2).default(1.3),
  terminalContrast: z.int().min(1).max(7).default(1),
  brightBold: z.boolean().default(true),
  scrollInput: z.boolean().default(true),
  wordSeparator: z.string().max(80).default(''),
  blink: z.boolean().default(true),
  alt: z.boolean().default(false),
  scrollSpeed: z.int().min(1).max(6).default(1),
  pasteLines: z.boolean().default(true),
})
export type Device = z.infer<typeof preferenceSchema>
export const deviceDefaults = preferenceSchema.parse({})
const key = 'orbit.device.v1'
function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}')
    // Earlier versions persisted all defaults even when only another setting changed.
    if (!saved.widthVersion && saved.width === 820) delete saved.width
    return preferenceSchema.parse(saved)
  } catch {
    return deviceDefaults
  }
}
let device = read()
const watchers = new Set<() => void>()
function subscribe(cb: () => void) {
  watchers.add(cb)
  return () => {
    watchers.delete(cb)
  }
}
export const currentDevice = () => device
export const useDevice = () => useSyncExternalStore(subscribe, currentDevice)
export function configure(change: Partial<Device>) {
  const parsed = preferenceSchema.safeParse({ ...device, ...change })
  if (!parsed.success) return false
  try {
    localStorage.setItem(key, JSON.stringify({ ...parsed.data, widthVersion: 2 }))
  } catch {
    window.dispatchEvent(new CustomEvent('orbit-warning', { detail: '기기에 설정을 저장할 수 없습니다.' }))
    return false
  }
  device = parsed.data
  watchers.forEach((fn) => fn())
  return true
}
window.addEventListener('storage', (e) => {
  if (!e.key || e.key === key) {
    device = read()
    watchers.forEach((fn) => fn())
  }
})
export function chord(e: KeyboardEvent) {
  if (e.isComposing || (!e.metaKey && !e.ctrlKey) || (e.ctrlKey && e.metaKey)) return ''
  const symbols: Record<string, string> = {
    Comma: ',',
    Period: '.',
    BracketLeft: '[',
    BracketRight: ']',
    Slash: '/',
    Semicolon: ';',
    Backslash: '\\',
  }
  const k =
    symbols[e.code] ??
    (/^(Key[A-Z]|Digit\d)$/.test(e.code)
      ? e.code.at(-1)
      : e.key.startsWith('Arrow')
        ? e.key
        : e.key.toUpperCase())
  return (
    (e.ctrlKey && /Mac/.test(navigator.platform) ? 'Ctrl+' : 'Mod+') +
    (e.shiftKey ? 'Shift+' : '') +
    (e.altKey ? 'Alt+' : '') +
    k
  )
}
export const binding = (id: Shortcut) => device.bindings[id] ?? commands[id][1]
export function matches(e: KeyboardEvent, id: Shortcut) {
  if (
    e.defaultPrevented ||
    e.isComposing ||
    e.repeat ||
    (e.target instanceof Element && e.target.closest('[data-record-key]'))
  )
    return false
  if (id !== 'surface' && device.terminalKeys && e.target instanceof Element && e.target.closest('.xterm'))
    return false
  return !!binding(id) && chord(e) === binding(id)
}
export function surfaceValue(v?: string | null): Surface | undefined {
  return v === 'chat' || v === 'terminal' ? v : undefined
}
export function chooseSurface(id: string, kind?: Surface) {
  try {
    if (kind) localStorage.setItem('orbit.surface:' + id, kind)
    else localStorage.removeItem('orbit.surface:' + id)
  } catch {
    /* use default when storage is unavailable */
  }
}
export function lastSurface(id: string) {
  try {
    return surfaceValue(localStorage.getItem('orbit.surface:' + id))
  } catch {
    return undefined
  }
}
// Only a deliberate terminal open may use the preferred shell. Never restore from a URL or saved layout.
let shellTab: string | undefined
export function requestShellTab(id: string) {
  shellTab = id
  window.dispatchEvent(new Event('orbit-shell-tab'))
}
export function requestedShellTab(id: string) {
  return shellTab === id
}
export function clearShellTab(id: string) {
  if (shellTab === id) shellTab = undefined
}
let requestedAgent: string | undefined
export function wantsAgent(id: string) {
  return requestedAgent === id
}
export function consumeAgent(id: string) {
  if (requestedAgent === id) requestedAgent = undefined
}
let requestedShell: string | undefined
export function requestTerminal(id: string, agentOnly = false) {
  requestedAgent = id
  requestedShell = !agentOnly && device.shellDefault ? id : undefined
  window.dispatchEvent(new CustomEvent('orbit-terminal-open', { detail: id }))
}
export function wantsShell(id: string) {
  return requestedShell === id
}
export function consumeShell(id: string) {
  if (requestedShell === id) requestedShell = undefined
}
const oneTime = new Map<string, Surface>()
export function openAs(id: string, surface: Surface) {
  if (surface === 'terminal') requestTerminal(id, true)
  oneTime.set(id, surface)
}
export function requestedSurface(id: string) {
  return oneTime.get(id)
}
export function opened(id: string) {
  oneTime.delete(id)
}
export function focusRun(thread: string, run: string) {
  const next = '#thread/' + encodeURIComponent(thread) + '/' + encodeURIComponent(run)
  if (location.hash === next) window.dispatchEvent(new Event('orbit-refocus'))
  else location.hash = next
}
