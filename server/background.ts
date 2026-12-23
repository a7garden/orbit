import { execFile } from 'node:child_process'
import { lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { alertFor, alertId, duringQuietHours } from '../shared/alerts.ts'
import type { AlertRun } from '../shared/model.ts'

export type BackgroundEvent = Pick<AlertRun, 'id' | 'phase' | 'thread' | 'automation' | 'resume_at'> & {
  project: string | null
}
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const options = z.strictObject({
  sound: z.boolean(),
  quiet: z.boolean(),
  quietFrom: time,
  quietTo: time,
  muted: z.record(z.string(), z.boolean()),
  events: z.record(z.string(), z.boolean()),
})
type Notice = { kind: NonNullable<ReturnType<typeof alertFor>>; thread: string; run: string; sound: boolean }
function deliver(note: Notice) {
  // Launch the signed-in user's installed helper without a window or credentials.
  const p = execFile(
    '/Applications/orbit.app/Contents/MacOS/orbit',
    ['--background-alert'],
    { timeout: 10000 },
    (error) => {
      if (error) console.warn('Mac 백그라운드 알림을 표시하지 못했습니다. 앱 버전과 알림 권한을 확인하세요.')
    },
  )
  p.stdin?.on('error', () => {})
  p.stdin?.end(JSON.stringify(note))
}
export class BackgroundAlerts {
  #seen: Set<string>
  #path: string
  #send: (note: Notice) => void
  constructor(root: string, initial: BackgroundEvent[], send = deliver) {
    this.#path = join(root, 'mac-alerts.json')
    this.#seen = new Set(initial.map(alertId))
    this.#send = send
  }
  change(rows: BackgroundEvent[], macOpen: boolean, now = new Date()) {
    const previous = this.#seen
    this.#seen = new Set(rows.map(alertId))
    if (macOpen) return
    const fresh = rows.filter((r) => !previous.has(alertId(r)))
    if (!fresh.length) return
    try {
      const stat = lstatSync(this.#path)
      if (!stat.isFile() || stat.nlink !== 1 || stat.size > 128 * 1024) return
      const prefs = options.parse(JSON.parse(readFileSync(this.#path, 'utf8')))
      if (prefs.quiet && duringQuietHours(now.toTimeString().slice(0, 5), prefs.quietFrom, prefs.quietTo))
        return
      for (const row of fresh) {
        const kind = alertFor(row)
        if (
          !kind ||
          prefs.events[kind] === false ||
          prefs.muted['thread:' + row.thread] ||
          (row.project && prefs.muted['project:' + row.project])
        )
          continue
        this.#send({ kind, thread: row.thread, run: row.id, sound: prefs.sound })
      }
    } catch {
      /* absent or unreadable opt-in is always off */
    }
  }
}
