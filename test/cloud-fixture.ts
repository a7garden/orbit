import { generateKeyPair, SignJWT } from 'jose'
import type { CloudAccess } from '../server/cloud-access.ts'

export async function cloudFixture() {
  const { privateKey, publicKey } = await generateKeyPair('RS256')
  const cloud: CloudAccess = {
    host: 'orbit.a7garden.com',
    team: 'test.cloudflareaccess.com',
    email: 'owner@example.com',
    audience: 'a'.repeat(64),
    keys: async () => publicKey,
  }
  const local = '127.0.0.1:47821'
  const origin = 'https://' + cloud.host
  const headers = {
    host: cloud.host,
    'x-forwarded-proto': 'https',
    'cf-access-authenticated-user-email': cloud.email,
  }
  const issue = (patch: Record<string, unknown> = {}) =>
    new SignJWT({
      email: cloud.email,
      aud: [cloud.audience],
      iss: 'https://' + cloud.team,
      sub: 'user',
      exp: Math.floor(Date.now() / 1000) + 60,
      ...patch,
    })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuedAt()
      .sign(privateKey)
  return { local, cloud, origin, headers, issue }
}
