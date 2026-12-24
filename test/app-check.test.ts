import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { checkApp } from '../server/app-check.ts'
import { trials } from '../server/app-trial.ts'
import type { Design, Scenario } from '../plugins/studio/contract.ts'

const chrome = [
  '/Applications/Google Chrome.app',
  '/opt/google/chrome/chrome',
  '/usr/bin/google-chrome',
].some((p) => existsSync(p))
const app = (html: string, scenarios?: Scenario[]): Design => ({
  name: 'Example',
  id: crypto.randomUUID(),
  parent: null,
  created: 1,
  html,
  scenarios,
})
test(
  'HTML apps can compose accessible controls in the isolated frame without HTML interpolation',
  { skip: !chrome },
  async () => {
    const html = `<body><output></output><script>
    const ui = orbit.ui
    const warning = ui.notice('<b>pending</b>', 'warning')
    if (warning.querySelector('b')) throw Error('parsed a text label')
    const status = ui.status('Ready','success')
    const meter = ui.progress('Reviews',1,2)
    if (![status,warning].every(el => el.getAttribute('role') === 'status') ||
        meter.querySelector('progress').getAttribute('aria-valuetext') !== '1 / 2') throw Error('missing semantics')
    document.body.append(warning,status,meter,
      ui.disclosure('Check',ui.button('Review',()=>{
        document.querySelector('output').textContent = document.querySelector('progress').value + ' reviewed'
      })))
  </script></body>`
    const result = await checkApp(
      app(html, [
        {
          name: 'disclose and review',
          steps: [
            { op: 'click', selector: 'summary' },
            { op: 'click', selector: 'button' },
            { op: 'expect', selector: 'output', text: '1 reviewed' },
          ],
        },
      ]),
    )
    assert.equal(result.status, 'passed', JSON.stringify(result.errors))
  },
)

test('manual preview: isolated methods and rows use production input validation', () => {
  const trial = trials()
  const spec = {
    settings: { scale: 2 },
    initial: { count: 10 },
    methods: [
      {
        id: 'increment',
        description: 'count',
        body: 'store.n=(store.n??state.count)+settings.scale;return store.n',
      },
    ],
  }
  const { key } = trial({ spec })
  assert.ok(key)
  const message = { operation: 'increment', request: true }
  try {
    assert.equal(trial({ key, message }).value, 12)
    assert.equal(trial({ key, message }).value, 14)
    assert.throws(() => trial({ key, message: { operation: 'save', input: [] } }))
    assert.throws(() => trial({ key, message: { operation: 'unknown', input: {} } }))
    trial({
      key,
      message: { operation: 'notes', request: 'rows', input: { op: 'insert', values: { name: 'test' } } },
    })
    const result = trial({ key, message: { operation: 'notes', request: 'rows', input: { op: 'list' } } })
    assert.equal((result.value as { count: number }).count, 1)
  } finally {
    trial({ key, close: true })
  }
  assert.throws(() => trial({ key, message }))
})
test(
  'ledger package validates input and persists through edit, reload, and delete',
  { skip: !chrome, timeout: 30000 },
  async () => {
    const ledger = JSON.parse(readFileSync(new URL('../examples/ledger.orbit.json', import.meta.url), 'utf8'))
    const report = await checkApp(ledger)
    assert.equal(report.status, 'passed', JSON.stringify(report.errors))
    assert.equal(report.scenarios.length, 2)
    assert.ok(report.reloaded)
  },
)
test(
  'Chrome rejects silent buttons, invalid saves, unknown operations and delayed exceptions',
  { skip: !chrome, timeout: 60000 },
  async () => {
    for (const [action, error] of [
      ['', '변화 없음'],
      ['orbit.save([1])', '저장'],
      ["orbit.apply('bogus',{})", '지원하지 않는'],
      ['setTimeout(()=>missingFunction(),500)', 'missingFunction'],
    ]) {
      const report = await checkApp(app('<button onclick="' + action + '">저장</button>'))
      assert.equal(
        report.status,
        'failed',
        action + ': ' + JSON.stringify({ controls: report.controls, errors: report.errors }),
      )
      assert.equal(report.controls, 1, JSON.stringify(report.errors))
      assert.match(report.errors.join(' '), new RegExp(error), JSON.stringify(report.errors))
    }
  },
)
test(
  'Chrome reopens a real ledger, checks expected totals and catches regressions and narrow overflow',
  { skip: !chrome, timeout: 60000 },
  async () => {
    const steps: Scenario[] = [
      {
        name: 'persisted total',
        steps: [
          { op: 'fill', selector: 'input', value: '37' },
          { op: 'click', selector: 'button' },
          { op: 'reload' },
          { op: 'expect', selector: 'output', text: 'total:37' },
        ],
      },
    ]
    const html = `<input><button>Save</button><output></output><script>
 async function draw(){const x=await orbit.rows('ledger',{op:'list',sum:'amount'});document.querySelector('output').textContent='total:'+x.sum}
 document.querySelector('button').onclick=async()=>{await orbit.rows('ledger',{op:'insert',values:{amount:Number(document.querySelector('input').value)}});await draw()}
 draw()</script>`
    const result = await checkApp(app(html, steps))
    assert.equal(result.status, 'passed', JSON.stringify(result.errors))
    assert.equal(result.reloaded, true)
    assert.equal(result.screens.length, 2)
    assert.ok(result.screens.every((s) => s.image.startsWith('data:image/jpeg;base64,')))
    const broken = await checkApp(app('<style>body{width:700px}</style>' + html.replace('x.sum', '0')), {
      previous: steps,
    })
    assert.equal(broken.status, 'failed')
    assert.match(broken.errors.join(' '), /390px/)
    assert.match(broken.errors.join(' '), /persisted total/)
  },
)
