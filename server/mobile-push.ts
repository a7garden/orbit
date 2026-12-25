import { readFileSync, lstatSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { connect } from 'node:http2'
import { importPKCS8, SignJWT } from 'jose'
import { z } from 'zod'

export type MobileNotice = {
  kind: 'attention' | 'complete' | 'error' | 'test'
  thread?: string
  run?: string
}
export type PushProvider = {
  environment: 'development' | 'production'
  topic: string
  send(token: string, notice: MobileNotice & { device: string }): Promise<'accepted' | 'expired' | 'failed'>
}

export function privateFile(path: string) {
  const stat = lstatSync(path)
  if (
    !stat.isFile() ||
    stat.nlink !== 1 ||
    stat.size > 65536 ||
    (process.platform !== 'win32' && ((stat.mode & 0o077) !== 0 || stat.uid !== process.getuid?.()))
  )
    throw Error('Invalid mobile file permissions')
  return readFileSync(path, 'utf8')
}

// APNs resolves the localized string on the phone. Never include user text,
// project names, tool parameters, host addresses or actionable approvals.
export function notificationPayload(device: string, n: MobileNotice) {
  return JSON.stringify({
    aps: { alert: { title: 'Orbit', 'loc-key': 'orbit.' + n.kind }, sound: 'default' },
    device,
    thread: n.thread,
    run: n.run,
  })
}
const config = z.strictObject({
  teamId: z.string().regex(/^[A-Z0-9]{10}$/),
  keyId: z.string().regex(/^[A-Z0-9]{10}$/),
  topic: z.string().regex(/^[a-zA-Z0-9.-]{3,160}$/),
  environment: z.enum(['development', 'production']),
})

export async function applePush(root: string): Promise<PushProvider | undefined> {
  const file = join(root, 'mobile-apns.json')
  if (!existsSync(file)) return
  const { teamId, keyId, topic, environment } = config.parse(JSON.parse(privateFile(file)))
  const key = await importPKCS8(privateFile(join(root, 'mobile-apns.p8')), 'ES256')
  const origin =
    environment === 'production' ? 'https://api.push.apple.com' : 'https://api.sandbox.push.apple.com'
  let issued = 0,
    jwt = ''
  return {
    environment,
    topic,
    async send(token, notice) {
      const now = Math.floor(Date.now() / 1000)
      if (!jwt || now - issued >= 3000) {
        jwt = await new SignJWT({})
          .setProtectedHeader({ alg: 'ES256', kid: keyId })
          .setIssuer(teamId)
          .setIssuedAt(now)
          .sign(key)
        issued = now
      }
      return new Promise((resolve) => {
        const client = connect(origin)
        const finish = (result: 'accepted' | 'expired' | 'failed') => {
          clearTimeout(timeout)
          client.destroy()
          resolve(result)
        }
        const timeout = setTimeout(() => finish('failed'), 10000)
        client.on('error', () => finish('failed'))
        const request = client.request({
          ':method': 'POST',
          ':path': '/3/device/' + token,
          authorization: 'bearer ' + jwt,
          'apns-topic': topic,
          'apns-push-type': 'alert',
          'apns-expiration': String(now + 300),
          'apns-priority': '10',
          ...(notice.run ? { 'apns-collapse-id': notice.run } : {}),
        })
        let status = 0,
          body = ''
        request.on('response', (h) => {
          status = Number(h[':status'])
        })
        request.on('data', (c) => {
          if (body.length < 2048) body += c
        })
        request.on('error', () => finish('failed'))
        request.on('end', () =>
          finish(
            status === 200
              ? 'accepted'
              : status === 410 || (status === 400 && body.includes('BadDeviceToken'))
                ? 'expired'
                : 'failed',
          ),
        )
        request.end(notificationPayload(notice.device, notice))
      })
    },
  }
}
