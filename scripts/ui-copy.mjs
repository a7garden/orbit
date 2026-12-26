// Inspect only the client bundle. Never translate rendered DOM, host records or model output.
import { parseAst } from 'rolldown/parseAst'
import { readdirSync, readFileSync } from 'node:fs'
import { relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const support = new Set([
  'web/preferences.ts',
  'web/mobile/sample.ts',
  'web/resource.ts',
  'web/confirm.ts',
  'plugins/preferences/search.ts',
  'plugins/threads/photos.ts',
  'plugins/threads/draft-store.ts',
  'plugins/browser/connection.ts',
  'shared/sidebar.ts',
  'shared/agents.ts',
  'shared/session-tabs.ts',
  'shared/model.ts',
  'shared/browser.ts',
  'plugins/generated/catalog.ts',
])
const client = (file) => /^(web|plugins)\/.*\.tsx$/.test(file) || support.has(file)
const hangul = /[가-힣]/u

export function uiCopy(file, code, collect) {
  if (!client(file)) return
  const edits = []
  // Sidebar strings are also used as filter and CSS keys; collect but never rewrite them.
  code = code.replaceAll('\r\n', '\n')
  const ast = parseAst(code, { lang: file.endsWith('tsx') ? 'tsx' : 'ts' })
  function visit(node, parent) {
    if (!node || typeof node !== 'object' || (node.type?.startsWith('TS') && !node.expression)) return
    const type = node.type
    if (
      type === 'CallExpression' &&
      node.callee.type === 'MemberExpression' &&
      node.callee.property.name === 'toLocaleString' &&
      !node.arguments.length
    ) {
      edits.push([node.end - 1, node.end - 1, '__orbitLocale'])
    }
    if (
      type === 'Literal' &&
      node.value === 'ko-KR' &&
      ['CallExpression', 'NewExpression'].includes(parent.type)
    ) {
      edits.push([node.start, node.end, '__orbitLocale'])
      return
    }
    if (type === 'JSXText' || type === 'Literal' || type === 'TemplateElement') {
      const source = type === 'TemplateElement' ? node.value.cooked : node.value
      if (typeof source !== 'string' || !hangul.test(source)) return
      if (parent.type === 'Property' && parent.key === node && file !== 'plugins/preferences/search.ts')
        return
      const key = source.trim().replace(/\s*\n\s*/g, ' ')
      if (!key || key.includes('<!DOCTYPE') || key.includes('<html') || source.includes('```')) return
      const expr = `__orbitText(${JSON.stringify(key)})`
      let value = expr
      {
        const left = source.match(/^\s+/)?.[0]?.replace(/.*\n\s*/s, '') ?? ''
        const right = source.match(/\s+$/)?.[0]?.replace(/\s*\n.*/s, '') ?? ''
        if (left || right)
          value = `(${left ? JSON.stringify(left) + '+' : ''}${expr}${right ? '+' + JSON.stringify(right) : ''})`
      }
      if (type === 'JSXText' || parent.type === 'JSXAttribute') value = `{${value}}`
      if (type === 'TemplateElement') value = '${' + value + '}'
      if (parent.type === 'Property' && parent.key === node) value = `[${value}]`
      // Oxc's TypeScript spans include the surrounding backticks or interpolation delimiters.
      if (type === 'TemplateElement') {
        const start = node.start + 1
        edits.push([start, start + node.value.raw.length, value])
      } else edits.push([node.start, node.end, value])
      collect?.(key, file)
      return
    }
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) {
        for (const entry of child) visit(entry, node)
      } else if (child?.type) visit(child, node)
    }
  }
  visit(ast)
  if (!edits.length || file === 'shared/sidebar.ts') return
  let result = '',
    position = 0
  for (const [start, end, value] of edits.sort((a, b) => a[0] - b[0])) {
    result += code.slice(position, start) + value
    position = end
  }
  return (
    result +
    code.slice(position) +
    `\nimport { text as __orbitText, locale as __orbitLocale } from '/web/locale.ts'\n`
  )
}

export function catalog() {
  const entries = new Map()
  for (const dir of ['web', 'plugins', 'shared']) {
    for (const path of readdirSync(root + dir, { recursive: true }).sort()) {
      const file = dir + '/' + path.split(sep).join('/')
      if (client(file))
        uiCopy(file, readFileSync(root + file, 'utf8'), (key) =>
          entries.set(key, (entries.get(key) ?? 0) + 1),
        )
    }
  }
  for (const native of [
    'mac/Orbit.swift',
    'mac/PermissionDrop.swift',
    'mac/Notices.swift',
    'windows/main.cjs',
  ]) {
    const source = readFileSync(root + native, 'utf8')
    for (const match of source.matchAll(/orbitText\((["'])(.+?)\1\)/g)) {
      const key = match[2].trim()
      entries.set(key, (entries.get(key) ?? 0) + 1)
    }
  }
  // Stored default labels have fixed IDs and are only localized at display boundaries.
  const mainRole = readFileSync(root + 'plugins/bots/offers.ts', 'utf8').match(
    /export const mainRole =\s*'([^']+)'/,
  )?.[1]
  if (!mainRole) throw Error('Missing built-in Orbit role')
  for (const label of ['홈', '오빗', mainRole]) entries.set(label, 1)
  return entries
}
export const localize = {
  name: 'orbit-ui-copy',
  enforce: 'pre',
  transform(code, id) {
    return uiCopy(relative(root, id).split(sep).join('/'), code)
  },
}
