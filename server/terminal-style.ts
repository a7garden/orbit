import { open } from 'node:fs/promises'
import { constants } from 'node:fs'
import { homedir } from 'node:os'
import { directions, type TerminalImport } from '../shared/terminal-import.ts'
import { basename, join } from 'node:path'
import {
  ansiNames,
  terminalStyle,
  type TerminalPreview,
  type TerminalStyle,
} from '../shared/terminal-style.ts'

// Only read known regular files. Never source a shell profile, follow includes or return command/environment fields.
async function read(path: string) {
  let fd
  try {
    fd = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    const stat = await fd.stat()
    if (!stat.isFile() || stat.size > 262144) return ''
    const bytes = Buffer.alloc(262145)
    const { bytesRead } = await fd.read(bytes)
    return bytesRead < bytes.length ? bytes.toString('utf8', 0, bytesRead) : ''
  } catch {
    return ''
  } finally {
    await fd?.close()
  }
}

export function parseStyle(raw: string, kitty = false) {
  const style: Partial<TerminalStyle> = {}
  let theme = ''
  for (const line of raw.split(/\r?\n/)) {
    const palette = line
      .trim()
      .match(kitty ? /^color(\d{1,2})\s+(#[a-f0-9]{6})$/i : /^palette\s*=\s*(\d{1,2})=(#[a-f0-9]{6})$/i)
    if (palette && ansiNames[Number(palette[1])]) {
      ;(style.ansi ??= {})[ansiNames[Number(palette[1])]] = palette[2]
    }
    const pair = line.trim().match(kitty ? /^([a-z_]+)\s+(.+)$/i : /^([a-z-]+)\s*=\s*(.+)$/i)
    if (!pair) continue
    const key = pair[1].replaceAll('_', '-')
    const value = pair[2].trim().replace(/^"([^"]+)"$/, '$1')
    if (key === 'theme' && /^[\p{L}\p{N} ._()+-]{1,80}$/u.test(value) && !value.startsWith('.')) theme = value
    const assign = <K extends keyof TerminalStyle>(k: K, v: unknown) => {
      const parsed = terminalStyle.shape[k].safeParse(v)
      if (parsed.success) Object.assign(style, { [k]: parsed.data })
    }
    if (key === 'font-family' && !style.font) assign('font', value)
    if (key === 'font-size') assign('size', Math.round(Number(value)))
    if (key === 'background' || key === 'foreground') assign(key, value)
    if (key === 'cursor-color' || key === 'cursor') assign('cursor', value)
    if (key === 'cursor-style' || key === 'cursor-shape') assign('shape', value === 'beam' ? 'bar' : value)
    if (key === 'scrollback-lines') assign('scrollback', Number(value))
  }
  return { style, theme }
}

export async function importedStyles(
  home = homedir(),
  themes = '/Applications/Ghostty.app/Contents/Resources/ghostty/themes',
) {
  const output: TerminalPreview[] = []
  const paths = [
    '.config/ghostty/config',
    '.config/ghostty/config.ghostty',
    'Library/Application Support/com.mitchellh.ghostty/config',
    'Library/Application Support/com.mitchellh.ghostty/config.ghostty',
  ]
  const ghost = parseStyle((await Promise.all(paths.map((p) => read(join(home, p))))).join('\n'))
  const base = ghost.theme ? parseStyle(await read(join(themes, ghost.theme))).style : {}
  const style = { ...base, ...ghost.style }
  if (base.ansi && ghost.style.ansi) style.ansi = { ...base.ansi, ...ghost.style.ansi }
  if (Object.keys(style).length) output.push({ source: 'Ghostty', style, theme: ghost.theme || undefined })
  const kitty = parseStyle(await read(join(home, '.config/kitty/kitty.conf')), true)
  if (Object.keys(kitty.style).length) output.push({ source: 'Kitty', style: kitty.style })
  return output
}

// Only recognize complete, single-stroke focus bindings in [keys]. Never import commands.
export function paneBindings(raw: string) {
  const keys: TerminalImport['herdr'] = {}
  let section = false
  for (const line of raw.split(/\r?\n/)) {
    const text = line.split('#')[0].trim()
    if (text.startsWith('[')) section = text === '[keys]'
    if (!section) continue
    const pair = /^focus_pane_(left|right|up|down)\s*=\s*(.+)$/.exec(text)
    if (!pair) continue
    const dir = directions.find((d) => d.toLowerCase() === pair[1])!
    for (const [, ctrl, shift, alt, key] of pair[2].matchAll(
      /"(ctrl|cmd)\+(shift\+)?(alt\+)?(left|right|up|down)"/g,
    )) {
      const arrow = directions.find((d) => d.toLowerCase() === key)!
      keys[`pane${dir}`] =
        (ctrl === 'ctrl' ? 'Ctrl+' : 'Mod+') + (shift ? 'Shift+' : '') + (alt ? 'Alt+' : '') + 'Arrow' + arrow
      break
    }
  }
  return keys
}

export function promptName(raw: string) {
  const lines = raw
    .split(/\r?\n/)
    .filter((l) => !/^\s*#/.test(l))
    .map((l) => l.replace(/\s+#.*$/, ''))
    .join('\n')
  if (/\bstarship\s+init\b/i.test(lines)) return 'Starship'
  if (/\boh-my-posh\s+init\b/i.test(lines)) return 'Oh My Posh'
  if (/powerlevel10k|\.p10k\.zsh/i.test(lines)) return 'Powerlevel10k'
  if (/oh-my-zsh\.sh/.test(lines)) return 'Oh My Zsh'
  if (
    /^\s*(?:(?:export|typeset)\s+)?(?:PS1|PROMPT|RPROMPT)=|^\s*function\s+(?:fish_prompt|prompt)\b/im.test(
      lines,
    )
  )
    return '사용자 지정'
}

export async function terminalProfiles(home = homedir(), env = process.env) {
  const config = env.XDG_CONFIG_HOME || join(home, '.config')
  const z = env.ZDOTDIR || home
  const shell = basename(env.SHELL || (process.platform === 'darwin' ? '/bin/zsh' : '/bin/bash'))
  const files =
    process.platform === 'win32'
      ? ['PowerShell', 'WindowsPowerShell'].flatMap((d) =>
          ['profile.ps1', 'Microsoft.PowerShell_profile.ps1'].map((f) => join(home, 'Documents', d, f)),
        )
      : shell === 'fish'
        ? [join(config, 'fish/config.fish'), join(config, 'fish/functions/fish_prompt.fish')]
        : shell === 'zsh'
          ? [join(z, '.zprofile'), join(z, '.zshrc'), join(z, '.zlogin')]
          : shell === 'bash'
            ? ['.bash_profile', '.bash_login', '.profile', '.bashrc'].map((f) => join(home, f))
            : []
  const [styles, herdr, profiles] = await Promise.all([
    importedStyles(home),
    read(join(config, 'herdr/config.toml')),
    Promise.all(files.map(read)),
  ])
  return { styles, herdr: paneBindings(herdr), prompt: promptName(profiles.join('\n')) }
}
