import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto'
import { existsSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { alertFor, alertId } from '../shared/alerts.ts'
import type { BackgroundEvent } from './background.ts'
import { privateFile, type MobileNotice, type PushProvider } from './mobile-push.ts'

const hash = (value: string) => createHash('sha256').update(value).digest('hex')
export const registration = z.strictObject({
  token: z.string().regex(/^(?:[a-f0-9]{2}){32,128}$/),
  topic: z.string().max(160),
  environment: z.enum(['development', 'production']),
  completed: z.boolean(),
})
const device = z.strictObject({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(48),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  created: z.number(),
  expires: z.number(),
  address: z.string().max(256),
  push: registration.optional(),
})
type Device = z.infer<typeof device>
type Question = { id: string; thread: string; run: string }
const limit = 16
function notices(rows: BackgroundEvent[], questions: Question[]) {
  const current = new Map<string, MobileNotice>()
  for (const r of rows) {
    const alert = alertFor(r)
    if (alert)
      current.set(alertId(r), {
        thread: r.thread,
        run: r.id,
        kind:
          alert === 'done' || alert === 'automation'
            ? 'complete'
            : alert === 'failed' || alert === 'automationError' || alert === 'uncertain'
              ? 'error'
              : 'attention',
      })
  }
  for (const q of questions) current.set(q.id, { thread: q.thread, run: q.run, kind: 'attention' })
  return current
}

export class MobileDevices {
  #path: string
  #paired: Device[] = []
  #invite?: { code: string; expires: number; attempts: number }
  #previous = new Set<string>()
  #ready = false
  #provider?: PushProvider
  #lastTest = new Map<string, number>()
  readonly address?: string
  constructor(root: string, address?: string, provider?: PushProvider) {
    this.#path = join(root, 'mobile-devices.json')
    this.address = address
    this.#provider = provider
    if (existsSync(this.#path))
      this.#paired = z
        .array(device)
        .max(limit)
        .parse(JSON.parse(privateFile(this.#path)))
  }
  get pushReady() {
    return !!this.#provider
  }
  get invitationExpiry() {
    return this.#invite && this.#invite.expires > Date.now() ? this.#invite.expires : undefined
  }
  #save(devices: Device[]) {
    const current = devices.filter((d) => d.expires > Date.now())
    const tmp = this.#path + '.' + randomUUID()
    try {
      writeFileSync(tmp, JSON.stringify(current), { mode: 0o600, flag: 'wx' })
      renameSync(tmp, this.#path)
      this.#paired = current
    } finally {
      rmSync(tmp, { force: true })
    }
  }
  list() {
    return this.#paired
      .filter((d) => d.expires > Date.now())
      .map(({ id, name, created, expires, push }) => ({ id, name, created, expires, push: !!push }))
  }
  invite() {
    if (!this.address || this.list().length >= limit) return
    const code = randomInt(100000000).toString().padStart(8, '0')
    const expires = Date.now() + 300000
    this.#invite = { code, expires, attempts: 0 }
    return { address: this.address, code, expires }
  }
  cancel() {
    this.#invite = undefined
  }
  pair(code: string, name: string) {
    const invitation = this.#invite
    if (!invitation || !this.address || invitation.expires <= Date.now() || this.list().length >= limit)
      return
    if (++invitation.attempts >= 6) this.cancel()
    if (code !== invitation.code) return
    this.cancel()
    const token = randomBytes(32).toString('base64url')
    const now = Date.now()
    const row = device.parse({
      id: randomUUID(),
      name,
      digest: hash(token),
      address: this.address,
      created: now,
      expires: now + 90 * 86400000,
    })
    this.#save([...this.#paired, row])
    return { id: row.id, token, expires: row.expires }
  }
  authorize(token: string) {
    const digest = hash(token)
    return this.#paired.find(
      (d) => d.digest === digest && d.address === this.address && d.expires > Date.now(),
    )
  }
  revoke(id: string) {
    this.#save(this.#paired.filter((d) => d.id !== id))
    this.#lastTest.delete(id)
  }
  register(id: string, push?: z.infer<typeof registration>) {
    if (
      push &&
      (!this.#provider ||
        this.#provider.topic !== push.topic ||
        this.#provider.environment !== push.environment)
    )
      return false
    // A reinstalled client might be issued the same APNs token. Deliver only once.
    this.#save(
      this.#paired.map((row) =>
        row.id === id
          ? { ...row, push }
          : push && row.push?.token === push.token
            ? { ...row, push: undefined }
            : row,
      ),
    )
    return true
  }
  #active(d: Device) {
    return (
      d.expires > Date.now() &&
      d.address === this.address &&
      !!d.push &&
      !!this.#provider &&
      d.push.topic === this.#provider.topic &&
      d.push.environment === this.#provider.environment
    )
  }
  get listening() {
    return this.#paired.some((d) => this.#active(d))
  }
  async #send(d: Device, n: MobileNotice) {
    if (!this.#active(d)) return false
    const result = await this.#provider!.send(d.push!.token, { ...n, device: d.id }).catch(() => 'failed')
    if (result === 'expired' && this.#paired.find((v) => v.id === d.id)?.push === d.push) this.register(d.id)
    return result === 'accepted'
  }
  async test(id: string) {
    const device = this.#paired.find((d) => d.id === id)
    if (!device || Date.now() - (this.#lastTest.get(id) ?? 0) < 15000) return false
    this.#lastTest.set(id, Date.now())
    return this.#send(device, { kind: 'test' })
  }
  observe(rows: BackgroundEvent[], questions: Question[], baseline = false) {
    const current = notices(rows, questions)
    const previous = this.#previous
    this.#previous = new Set(current.keys())
    if (this.#ready && !baseline) {
      for (const [key, n] of current)
        if (!previous.has(key)) {
          for (const d of this.#paired)
            if (n.kind !== 'complete' || d.push?.completed) void this.#send(d, n).catch(() => {})
        }
    }
    this.#ready = true
  }
}
