import type { Frame, Page } from 'playwright-core'
import type { Design, Scenario } from '../plugins/studio/contract.ts'
import { frameDocument, framePolicy } from './widget-frame.ts'
import { AppTrial } from './app-trial.ts'
import { InputError } from './input-error.ts'

type Screen = { width: number; dark: boolean; issues: string[]; image: string }
export type CheckReport = {
  status: 'passed' | 'failed' | 'unavailable' | 'partial'
  controls: number
  errors: string[]
  limited: boolean
  scenarios: string[]
  regressions: number
  reloaded: boolean
  screens: Screen[]
}
type Parameters = { provider?: string; previous?: Scenario[] }

// DOM readiness alone does not guarantee layout: a newly mounted frame may
// still have zero-sized controls or be waiting for its first font layout.
async function rendered(frame: Frame) {
  await frame.evaluate(async () => {
    await document.fonts.ready
    await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
  })
}

async function inspect(page: Page, frame: Frame, width: number, dark: boolean): Promise<Screen> {
  await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' })
  await page.locator('iframe').evaluate((el, w) => el.setAttribute('width', String(w)), width)
  await frame.waitForFunction((target) => innerWidth === target, width)
  await rendered(frame)
  const issues = await frame.evaluate(() => {
    const warnings = new Set<string>()
    if (document.documentElement.scrollWidth > innerWidth + 2) warnings.add('가로 화면 넘침')
    if (!document.body.innerText.trim() && !document.querySelector('svg,img,video,canvas,input,textarea'))
      warnings.add('빈 화면')
    for (const el of Array.from(
      document.querySelectorAll<HTMLElement>('button,input,select,textarea,label,p,h1,h2,h3,output'),
    ).slice(0, 150)) {
      const box = el.getBoundingClientRect(),
        style = getComputedStyle(el)
      if (!box.width || !box.height || style.visibility === 'hidden') continue
      if (box.right > innerWidth + 2 || box.left < -2) warnings.add('화면 밖 요소: ' + el.tagName)
      if (
        style.overflowX === 'hidden' &&
        el.scrollWidth > el.clientWidth + 2 &&
        style.textOverflow !== 'ellipsis'
      )
        warnings.add('글자 잘림: ' + el.tagName)
      if (!el.innerText?.trim()) continue
      for (let parent: HTMLElement | null = el; parent; parent = parent.parentElement) {
        const s = getComputedStyle(parent)
        if (s.backgroundImage !== 'none') break
        if (s.backgroundColor === 'rgba(0, 0, 0, 0)') continue
        if (s.backgroundColor === style.color) warnings.add('글자와 배경색이 같음: ' + el.tagName)
        break
      }
    }
    return Array.from(warnings).slice(0, 5)
  })
  const bytes = await page.locator('iframe').screenshot({ type: 'jpeg', quality: 55, timeout: 2000 })
  const image = await page.evaluate(
    async (src) => {
      const img = new Image()
      img.src = src
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = 300
      canvas.height = Math.round((300 * img.height) / img.width)
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
      return canvas.toDataURL('image/jpeg', 0.7)
    },
    'data:image/jpeg;base64,' + bytes.toString('base64'),
  )
  return { width, dark, issues, image }
}

export async function checkApp(app: Design, options: Parameters = {}): Promise<CheckReport> {
  const errors: string[] = [],
    screens: Screen[] = [],
    scenarios: string[] = []
  let controls = 0,
    reloaded = false,
    regressions = 0,
    started = false
  let limited = !!(app.origins?.length || app.dependencies?.length)
  const report = (status: CheckReport['status']): CheckReport => ({
    status,
    controls,
    errors,
    limited,
    scenarios,
    regressions,
    reloaded,
    screens,
  })
  function fail(message: string) {
    const s = message.slice(0, 350)
    if (errors.length < 10 && !errors.includes(s)) errors.push(s)
  }
  let browser: import('playwright-core').Browser | undefined
  let session: AppTrial | undefined
  try {
    const { chromium } = await import('playwright-core')
    browser = await chromium.launch({
      channel: 'chrome',
      chromiumSandbox: true,
      headless: true,
      timeout: 8000,
      args: ['--mute-audio', '--disable-background-networking'],
    })
    const run = async () => {
      const context = await browser!.newContext({
        serviceWorkers: 'block',
        acceptDownloads: false,
        offline: true,
      })
      const root = 'https://orbit-check.invalid/'
      await context.route('**/*', (r) => {
        const url = r.request().url()
        if (url === root)
          return r.fulfill({
            contentType: 'text/html',
            body: '<!doctype html><body style="margin:0"></body>',
          })
        if (url === root + 'frame')
          return r.fulfill({
            contentType: 'text/html',
            headers: { 'content-security-policy': framePolicy },
            body: frameDocument,
          })
        return r.abort()
      })
      const page = await context.newPage()
      page.on('pageerror', (e) => fail(e.message))
      page.on('console', (e) => {
        if (e.type() === 'error' && !limited) fail(e.text())
      })
      page.setDefaultTimeout(1700)
      await page.clock.install()
      await page.goto(root)
      let live: Frame | undefined,
        requests = 0
      await page.exposeBinding('simulate', ({ frame }, msg) => {
        if (frame !== page.mainFrame() || !session) return { ok: false }
        try {
          if (++requests > 60) throw new InputError('검사 요청 횟수 초과')
          if (msg.request === 'agent') {
            limited = true
            return { ok: true, value: '예시 답변' }
          }
          if (msg.live === 'error') {
            fail(String(msg.value))
            return
          }
          return {
            ok: true,
            ...session.perform({ operation: msg.operation, input: msg.input, request: msg.request }),
          }
        } catch (e) {
          fail(e instanceof InputError ? e.message : '앱 작업 입력이 올바르지 않습니다.')
          return { ok: false }
        }
      })
      started = true
      async function mount(reset: boolean) {
        await page.evaluate(() => document.body.replaceChildren())
        if (reset) {
          session?.close()
          session = new AppTrial({ methods: app.methods, provider: options.provider })
          requests = 0
        } else reloaded = true
        await page.evaluate(
          ({ html, data }) =>
            new Promise<void>((resolve) => {
              const iframe = document.createElement('iframe')
              iframe.width = '900'
              iframe.height = '640'
              iframe.sandbox.add('allow-scripts')
              window.addEventListener(
                'message',
                (event) => {
                  if (event.source !== iframe.contentWindow || event.data !== 'orbit:ready') return
                  const port = event.ports[0]
                  port.onmessage = async ({ data: msg }) => {
                    if (!iframe.isConnected || !msg || (!msg.id && msg.live !== 'error')) return
                    const simulate = (
                      window as unknown as {
                        simulate: (
                          message: unknown,
                        ) => Promise<{ ok: boolean; context?: unknown; value?: unknown }>
                      }
                    ).simulate
                    const result = await simulate({
                      operation: msg.operation,
                      input: msg.input,
                      request: msg.request,
                      live: msg.live,
                      value: msg.value,
                    })
                    if (!msg.id) return
                    port.postMessage({ reply: msg.id, ok: result.ok, value: result.value })
                    if (result.context) port.postMessage({ context: result.context })
                  }
                  port.postMessage({ html, context: JSON.parse(data) })
                  resolve()
                },
                { once: true },
              )
              iframe.src = '/frame'
              document.body.append(iframe)
            }),
          { html: app.html, data: JSON.stringify(session!.context()) },
        )
        live = page.frames().find((f) => f.url() === root + 'frame')!
        await live.waitForFunction(() => document.readyState === 'complete' && 'orbit' in window)
        await rendered(live)
        return live
      }
      // Drive virtual timers, then drain the real host bridge. No fixed wall-clock sleeps.
      async function settle(frame: Frame) {
        await page.clock.runFor(750)
        await frame.waitForFunction(() => !(window as unknown as { orbit: { saving: boolean } }).orbit.saving)
      }
      const buttons = (frame: Frame) =>
        frame.locator('button:visible:enabled,input[type=button]:visible:enabled,[role=button]:visible')
      const start = await mount(true)
      await settle(start)
      const hadButton = (await buttons(start).count()) > 0
      for (const [width, dark] of [
        [900, false],
        [390, true],
      ] as const) {
        const screen = await inspect(page, start, width, dark)
        screens.push(screen)
        for (const issue of screen.issues) fail(width + 'px · ' + issue)
      }
      await page.emulateMedia({ colorScheme: 'light' })
      const previous = options.previous ?? []
      const cases = [
        ...previous,
        ...(app.scenarios ?? []).filter(
          (s) => !previous.some((p) => JSON.stringify(p) === JSON.stringify(s)),
        ),
      ]
      if (cases.length) {
        for (const [index, test] of cases.entries()) {
          const before = errors.length
          try {
            let frame = await mount(true)
            await settle(frame)
            const initial = await frame.locator('body').innerText()
            let visibleChange = false
            for (const step of test.steps) {
              if (step.op === 'reload') {
                await settle(frame)
                frame = await mount(false)
                continue
              }
              const node = frame.locator('css=' + step.selector)
              if (step.op === 'fill') await node.fill(step.value)
              if (step.op === 'click') {
                await node.click()
                controls++
              }
              if (step.op === 'expect') {
                await settle(frame)
                await node.waitFor({ state: 'visible' })
                if (initial !== (await frame.locator('body').innerText())) visibleChange = true
                if ((await node.innerText()).trim() !== step.text)
                  throw Error(step.selector + '에서 예상한 결과를 찾지 못했습니다: ' + step.text)
              }
            }
            if (!session!.writes && !visibleChange)
              fail(test.name + ': 입력 후 확인 가능한 결과 변화가 없습니다.')
            if (before === errors.length) {
              scenarios.push(test.name)
              if (index < previous.length) regressions++
            }
          } catch (e) {
            fail(test.name + ': ' + (e as Error).message)
          }
        }
      } else {
        const frame = await mount(true)
        // The automatic probe remounts after the viewport checks. Wait for
        // that frame's initial render, just as we do for explicit scenarios.
        await settle(frame)
        const interactive = buttons(frame)
        // count() is instantaneous. A fresh frame must expose the controls we
        // saw at the same width before we can conclude there is nothing to test.
        if (hadButton) await interactive.first().waitFor({ state: 'visible' })
        const field = frame
          .locator(
            'textarea:visible:enabled,input:not([type]):visible:enabled,input[type=text]:visible:enabled',
          )
          .first()
        if (await field.count()) await field.fill('예시')
        const snapshot = () =>
          frame.evaluate(() =>
            JSON.stringify([
              document.body.innerText,
              ...Array.from(
                document.querySelectorAll('input,textarea,select'),
                (el) => (el as HTMLInputElement).value,
              ),
              ...Array.from(document.querySelectorAll('[aria-pressed],[aria-expanded],details'), (el) => [
                el.getAttribute('aria-pressed'),
                el.getAttribute('aria-expanded'),
                el.hasAttribute('open'),
              ]),
            ]),
          )
        const count = Math.min(await interactive.count(), 3)
        for (let i = 0; i < count; i++) {
          const button = interactive.nth(i)
          if (!(await button.isVisible())) continue
          const before = await snapshot(),
            writes = session!.writes
          const label = (await button.textContent())?.trim().slice(0, 48) || String(i + 1)
          await button.click()
          controls++
          await settle(frame)
          if (before === (await snapshot()) && writes === session!.writes)
            fail('확인 가능한 변화 없음: ' + label)
        }
        if (hadButton && !controls) fail('다시 연 화면에서 버튼을 검사하지 못했습니다.')
        if (session!.writes) await settle(await mount(false))
      }
      return report(errors.length ? 'failed' : limited || !cases.length ? 'partial' : 'passed')
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      return await Promise.race([
        run(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(Error('검사 시간 초과')), 20000)
        }),
      ])
    } finally {
      clearTimeout(timer)
    }
  } catch (e) {
    fail(started ? (e as Error).message : '격리된 Chrome을 시작하지 못했습니다.')
    return report(started ? 'failed' : 'unavailable')
  } finally {
    await browser?.close().catch(() => {})
    session?.close()
  }
}
