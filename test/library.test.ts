import assert from 'node:assert/strict'
import { test } from 'node:test'
import { widgetGuide, parseWidget } from '../shared/intelligence.ts'
import { artifactBlocks } from '../plugins/library/artifacts.ts'

test('artifact previews use the same visual contracts as chat and preserve code as text', () => {
  const widgets = widgetGuide.split('\n').filter((line) => parseWidget(line))
  assert.ok(widgets.length)
  const html = '<div>Example</div>'
  const input = [
    'Intro',
    ...widgets.map((line) => '```orbit-ui\n' + line + '\n```'),
    '~~~html\n' + html + '\n~~~',
  ].join('\n\n')
  const blocks = artifactBlocks(input)
  assert.deepEqual(
    blocks.slice(0, -1).map((b) => b.widget),
    widgets.map(parseWidget),
  )
  assert.deepEqual(blocks.at(-1), { language: 'html', text: html })
})

test('artifact previews exclude control messages, invalid widgets, quotes and inline code', () => {
  for (const source of [
    'Use `echo hello`',
    '```orbit-bots\n{}\n```',
    '```orbit-ui\nnot JSON\n```',
    '> ```js\n> 1\n> ```',
    '```txt\n' + 'x'.repeat(150000) + '\n```',
  ])
    assert.deepEqual(artifactBlocks(source), [])
})
