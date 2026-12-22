import type { IncomingHttpHeaders } from 'node:http'

export type Tailnet = { host: string; login: string }

// Serve must terminate HTTPS, forward the original Host and replace its identity
// headers. No alternate identity from cookies, query parameters or X-Forwarded-Host.
export function tailnetFrom(env: NodeJS.ProcessEnv): Tailnet | undefined {
  const host = env.ORBIT_SERVE_HOST
  const login = env.ORBIT_SERVE_LOGIN
  if (!host && !login) return
  if (!host || !login || !/^([a-z0-9-]+\.){2,}ts\.net(:[1-9]\d{0,4})?$/.test(host) || /\s/.test(login)) {
    throw Error('ORBIT_SERVE_HOST와 ORBIT_SERVE_LOGIN을 모두 지정하세요.')
  }
  return { host, login }
}

export function allowOrigin(
  local: string,
  headers: Headers | IncomingHttpHeaders,
  tailnet?: Tailnet,
  websocket = false,
) {
  const read = (name: string) => {
    const val = headers instanceof Headers ? headers.get(name) : headers[name]
    return Array.isArray(val) ? val.join(',') : val
  }
  const host = read('host')
  const origin = read('origin')
  const site = read('sec-fetch-site')
  if (site && site !== 'same-origin' && site !== 'none') return
  if (
    host === local &&
    !read('tailscale-user-login') &&
    !read('x-forwarded-for') &&
    !read('x-forwarded-proto') &&
    !read('forwarded')
  ) {
    if ((!origin && !websocket) || origin === 'http://' + local) return 'ws://' + local
    return
  }
  if (!tailnet || host !== tailnet.host || read('tailscale-user-login') !== tailnet.login) return
  if (read('x-forwarded-proto') !== 'https') return
  if ((!origin && !websocket) || origin === 'https://' + tailnet.host) return 'wss://' + tailnet.host
}
