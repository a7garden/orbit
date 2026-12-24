import en from './locales/en.json' with { type: 'json' }
import ja from './locales/ja.json' with { type: 'json' }
import simplified from './locales/zh-CN.json' with { type: 'json' }
import traditional from './locales/zh-TW.json' with { type: 'json' }

export const languages = {
  ko: '한국어',
  en: 'English',
  ja: '日本語',
  'zh-CN': '简体中文',
  'zh-TW': '繁體中文',
}
export type Locale = keyof typeof languages
const catalogs: Record<Exclude<Locale, 'ko'>, Record<string, string>> = {
  en,
  ja,
  'zh-CN': simplified,
  'zh-TW': traditional,
}
export function interpolate(pattern: string, args: Record<string, string>) {
  return pattern.replace(/\{(\w+)\}/g, (token, key) => (Object.hasOwn(args, key) ? args[key] : token))
}
export const languageKey = 'orbit.language.v1'
export function resolveLanguage(choice: string | null, system: string): Locale {
  if (choice && Object.hasOwn(languages, choice)) return choice as Locale
  try {
    const tag = new Intl.Locale(system.replaceAll('_', '-'))
    if (tag.language === 'zh') return tag.maximize().script === 'Hant' ? 'zh-TW' : 'zh-CN'
    if (tag.language === 'ko' || tag.language === 'ja') return tag.language
  } catch {
    /* Invalid system tag. */
  }
  return 'en'
}

function saved() {
  if (typeof window === 'undefined') return 'auto' as const
  try {
    const value = localStorage.getItem(languageKey)
    if (value && Object.hasOwn(languages, value)) return value as Locale
  } catch {
    /* Storage is optional. */
  }
  return 'auto' as const
}
export const choice = saved()
export const locale = resolveLanguage(choice, globalThis.navigator?.language || 'en')
if (typeof document !== 'undefined') document.documentElement.lang = locale

export function text(source: string, language: Locale = locale): string {
  if (language === 'ko') return source
  const dictionary = catalogs[language]
  if (Object.hasOwn(dictionary, source)) return dictionary[source]
  return Object.hasOwn(en, source) ? catalogs.en[source] : source
}
