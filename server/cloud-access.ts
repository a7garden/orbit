import { existsSync, readFileSync } from 'node:fs'
import type { IncomingHttpHeaders } from 'node:http'
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'
import { z } from 'zod'
import { allowOrigin, type Tailnet } from './access.ts'

const config = z.strictObject({
  host: z.literal('orbit.a7garden.com'),
  team: z.string().regex(/^[a-z0-9-]+\.cloudflareaccess\.com$/),
  audience: z.string().regex(/^[a-f0-9]{64}$/),
  email: z.email(),
})
export type CloudAccess = z.infer<typeof config> & { keys: JWTVerifyGetKey }
export function loadCloudAccess(path: string): CloudAccess | undefined {
  if (!existsSync(path)) return
  const settings = config.parse(JSON.parse(readFileSync(path, 'utf8')))
  return {
    ...settings,
    keys: createRemoteJWKSet(new URL('https://' + settings.team + '/cdn-cgi/access/certs'), {
      timeoutDuration: 4000,
    }),
  }
}
// Neither the tunnel nor the email header alone authenticates a caller.
// Verify the application JWT for HTTP, SSE and each WebSocket handshake.
export async function authorizedOrigin(
  local: string,
  headers: Headers | IncomingHttpHeaders,
  tailnet?: Tailnet,
  cloud?: CloudAccess,
  websocket = false,
  landing = false,
) {
  const get = (name: string) => (headers instanceof Headers ? headers.get(name) : headers[name])
  if (!cloud || get('host') !== cloud.host) return allowOrigin(local, headers, tailnet, websocket)
  const origin = get('origin'),
    site = get('sec-fetch-site'),
    token = get('cf-access-jwt-assertion')
  const base = 'https://' + cloud.host
  if (get('x-forwarded-proto') !== 'https' || typeof token !== 'string' || get('tailscale-user-login')) return
  if ((origin || websocket) && origin !== base) return
  // An identity provider redirect can be a cross-site navigation to the app shell.
  if (
    site &&
    site !== 'same-origin' &&
    site !== 'none' &&
    !(
      landing &&
      !websocket &&
      !origin &&
      get('sec-fetch-mode') === 'navigate' &&
      get('sec-fetch-dest') === 'document'
    )
  )
    return
  try {
    const { payload } = await jwtVerify(token, cloud.keys, {
      issuer: 'https://' + cloud.team,
      audience: cloud.audience,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'iat', 'email', 'sub'],
    })
    if (typeof payload.email !== 'string' || payload.email.toLowerCase() !== cloud.email.toLowerCase()) return
    return 'wss://' + cloud.host
  } catch {
    return
  }
}
