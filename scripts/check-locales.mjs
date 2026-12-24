import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { catalog, uiCopy } from './ui-copy.mjs'

const placeholders = (s) => (s.match(/\{\w+\}/g) ?? []).sort()
const source = catalog()
const issues = []
for (const lang of ['en', 'ja', 'zh-CN', 'zh-TW']) {
  const table = JSON.parse(readFileSync(new URL('../web/locales/' + lang + '.json', import.meta.url), 'utf8'))
  for (const key of source.keys()) {
    const value = table[key]
    if (typeof value !== 'string' || !value.trim()) issues.push([lang, 'missing', key])
    else if (placeholders(key).join() !== placeholders(value).join()) issues.push([lang, 'placeholder', key])
  }
  for (const key of Object.keys(table)) if (!source.has(key)) issues.push([lang, 'unused', key])
}
if (issues.length) {
  console.error(issues.slice(0, 25))
  throw Error(issues.length + ' catalog issues; see docs/localization.md')
}
// Verify the client compilation boundary with dynamic content and Windows line endings.
const example = 'const x = <b title="저장">삭제 {user.name}</b>\r\nconst y = `탭 ${number}개`'
const result = uiCopy('web/example.tsx', example)
assert.match(result, /title=\{__orbitText\("저장"\)\}/)
assert.ok(result.includes('{user.name}'))
assert.ok(result.includes('${number}${__orbitText("개")}'))
assert.equal(uiCopy('server/example.ts', example), undefined)
assert.equal(uiCopy('web/example.tsx', 'const x = <div>{message.text}</div>'), undefined)
assert.equal(uiCopy('shared/sidebar.ts', "const status = '실행 중'"), undefined)
console.log('Checked ' + source.size + ' UI strings × 4 translations, plus Korean source')
