import type { Design } from '../plugins/studio/contract.ts'
import { frameDocument, framePolicy } from './widget-frame.ts'
import { runMethod } from './app-services.ts'

export type CheckReport = {
  status: 'passed' | 'failed' | 'unavailable'
  controls: number
  errors: string[]
  limited: boolean
}

// Never use an owner's browser, cookies, files or live project. Both documents
// are fulfilled in memory. The sandbox's only bridge writes to this throwaway copy.
export async function checkApp(app: Design): Promise<CheckReport> {
  const errors: string[] = []
  let controls = 0
  const report = (status: CheckReport['status']) => ({
    status,
    controls,
    errors,
    limited: !!app.origins?.length,
  })
  const fail = (text: string) => {
    if (errors.length < 5 && !errors.includes(text)) errors.push(text.slice(0, 350))
  }
  let browser: import('playwright-core').Browser | undefined
  let started = false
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
        if (url === root) return r.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' })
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
      page.on('console', (msg) => {
        if (msg.type() === 'error' && !app.origins?.length) fail(msg.text())
      })
      page.setDefaultTimeout(1600)
      await page.goto(root)
      let store: unknown = {}
      const data = {
        view: 'canvas',
        state: {},
        items: [{}],
        settings: {},
        columns: ['대기', '완료'],
        pages: [],
        project: '검증',
        revision: 'check',
        stateRevision: null,
        preview: false,
      }
      await page.exposeBinding('simulate', ({ frame }, op: string, input: unknown, request: unknown) => {
        if (frame !== page.mainFrame()) return null
        if (request === 'agent') return '예시 답변'
        if (request) {
          const m = app.methods?.find((m) => m.id === op)
          if (!m) {
            fail('알 수 없는 서버 작업: ' + String(op).slice(0, 48))
            return null
          }
          try {
            const result = runMethod(m.body, { ...data, input, store })
            store = result.store
            return result.value
          } catch {
            fail('서버 작업 실행 실패: ' + m.id)
            return null
          }
        }
        if (op === 'save' && input && typeof input === 'object') {
          data.state = input
          data.items = [input]
        }
        return true
      })
      started = true
      // No browsing history, downloads, credentials or network access in this context.
      await page.evaluate(
        ({ html, data }) =>
          new Promise<void>((resolve) => {
            const frame = document.createElement('iframe')
            frame.width = '900'
            frame.height = '640'
            frame.sandbox.add('allow-scripts')
            window.addEventListener(
              'message',
              (event) => {
                if (event.source !== frame.contentWindow || event.data !== 'orbit:ready') return
                const port = event.ports[0]
                let count = 0
                port.onmessage = async ({ data: msg }) => {
                  if (++count > 24 || !msg?.id) return
                  const value = await (
                    window as unknown as {
                      simulate: (op: string, input: unknown, request: unknown) => Promise<unknown>
                    }
                  ).simulate(msg.operation, msg.input, msg.request)
                  if (msg.operation === 'save' && !msg.request)
                    port.postMessage({ context: { state: msg.input, items: [msg.input] } })
                  port.postMessage({ reply: msg.id, ok: true, value })
                }
                port.postMessage({ html, context: data })
                resolve()
              },
              { once: true },
            )
            frame.src = '/frame'
            document.body.append(frame)
          }),
        { html: app.html, data },
      )
      const frame = page.frames().find((f) => f.url() === root + 'frame')!
      await frame.waitForFunction(() => document.readyState === 'complete' && 'orbit' in window)
      const interactive = frame.locator(
        'button:visible:enabled, input[type=button]:visible:enabled, [role=button]:visible',
      )
      const field = frame
        .locator(
          'textarea:visible:enabled,input:not([type]):visible:enabled,input[type=text]:visible:enabled',
        )
        .first()
      if (await field.count()) await field.fill('예시')
      const count = Math.min(await interactive.count(), 3)
      for (let i = 0; i < count; i++) {
        const button = interactive.nth(i)
        if (!(await button.isVisible())) continue
        await button.click({ timeout: 650 })
        controls++
      }
      await frame.evaluate(
        () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
      )
      if (
        !(await frame
          .locator('body')
          .evaluate(
            (b) =>
              !!(b as HTMLElement).innerText.trim() ||
              !!b.querySelector('svg,img,video,canvas,input,button,textarea'),
          ))
      )
        fail('표시되는 콘텐츠가 없습니다.')
      return report(errors.length ? 'failed' : 'passed')
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      return await Promise.race([
        run(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('검사 시간 초과')), 7000)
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
  }
}
