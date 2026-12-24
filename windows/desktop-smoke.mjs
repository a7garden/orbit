import { _electron as electron } from 'playwright-core'
import { join } from 'node:path'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

if (process.env.GITHUB_ACTIONS !== 'true' || process.platform !== 'win32')
  throw Error('Windows runner required')
const home = mkdtempSync(join(tmpdir(), 'orbit-desktop-'))
const desktop = await electron.launch({
  executablePath: join(import.meta.dirname, 'dist/win-unpacked/Orbit.exe'),
  args: ['--user-data-dir=' + join(home, 'electron')],
  env: { ...process.env, USERPROFILE: home, HOME: home },
  timeout: 60000,
})
try {
  const page = await desktop.firstWindow({ timeout: 60000 })
  await page.waitForURL('http://127.0.0.1:47821/**')
  await page.locator('#root button').first().waitFor({ state: 'attached', timeout: 30000 })
  await page.evaluate(() => localStorage.setItem('orbit.language.v1', 'ja'))
  await page.reload()
  await page.waitForFunction(
    () => document.documentElement.lang === 'ja' && document.querySelector('#root button'),
    null,
    { timeout: 15000 },
  )
  const version = await desktop.evaluate(({ app }) => app.getVersion())
  assert.equal(version, '0.6.' + process.env.GITHUB_RUN_NUMBER)
  assert.equal(await page.evaluate(() => window.orbitWindows?.version), version)
  assert.equal(await page.evaluate(() => typeof window.require), 'undefined')
  const win = await desktop.browserWindow(page)
  await win.evaluate((window) => window.close())
  assert.equal(await win.evaluate((window) => window.isVisible()), false)
  assert.equal((await fetch('http://127.0.0.1:47821/')).status, 200)
} finally {
  await desktop.close()
  rmSync(home, { recursive: true, force: true, maxRetries: 5 })
}
