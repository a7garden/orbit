import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveLanguage, interpolate, text } from '../web/locale.ts'
import { botLabel, botRole, homeLabel } from '../web/builtin-labels.ts'
import type { Thread } from '../shared/model.ts'

test('language selection honors a device override, system script, region and English fallback', () => {
  assert.equal(resolveLanguage('ja', 'ko-KR'), 'ja')
  assert.equal(resolveLanguage(null, 'ko_KR'), 'ko')
  assert.equal(resolveLanguage('auto', 'ja-JP'), 'ja')
  assert.equal(resolveLanguage(null, 'zh'), 'zh-CN')
  assert.equal(resolveLanguage(null, 'zh-SG'), 'zh-CN')
  assert.equal(resolveLanguage(null, 'zh-HK'), 'zh-TW')
  assert.equal(resolveLanguage(null, 'zh-MO'), 'zh-TW')
  assert.equal(resolveLanguage(null, 'zh-Hant-CN'), 'zh-TW')
  assert.equal(resolveLanguage(null, 'zh-Hans-TW'), 'zh-CN')
  assert.equal(resolveLanguage('__proto__', 'fr-CA'), 'en')
  assert.equal(resolveLanguage('xx', '@'), 'en')
})

test('core controls have distinct localizations and runtime data stays literal', () => {
  assert.equal(text('저장', 'ko'), '저장')
  assert.equal(text('저장', 'en'), 'Save')
  assert.equal(text('설정', 'ja'), '設定')
  assert.equal(text('프로젝트', 'zh-CN'), '项目')
  assert.equal(text('프로젝트', 'zh-TW'), '專案')
  assert.equal(text('constructor', 'en'), 'constructor')
  assert.equal(
    interpolate(text('{name}에게 메시지 보내기…', 'en'), { name: '$& {name} 저장' }),
    'Message $& {name} 저장…',
  )
  const custom = { main: 1, name: '저장', role: '실행 중' } as Thread
  assert.equal(botLabel(custom), custom.name)
  assert.equal(botRole(custom), custom.role)
  assert.equal(homeLabel('홈', '홈 2'), '홈')
})
