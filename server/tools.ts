import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

import type { HostTools } from '../shared/model.ts'
import { inventory } from './chat-cli.ts'
export type Tools = HostTools
const opts = {
  timeout: 5000,
  maxBuffer: 32768,
  env: { ...process.env, CUA_DRIVER_RS_TELEMETRY_ENABLED: '0' },
}
export function permissions(status: unknown) {
  const data = status as Record<string, unknown> | null
  const accessibility = typeof data?.accessibility === 'boolean' ? data.accessibility : null
  const screen = typeof data?.screen_recording === 'boolean' ? data.screen_recording : null
  return { accessibility, screen, cuaReady: accessibility === true && screen === true }
}
async function inspectPermissions() {
  try {
    const { stdout } = await promisify(execFile)('cua-driver', ['permissions', 'status', '--json'], opts)
    return permissions(JSON.parse(stdout))
  } catch {
    return permissions(null)
  }
}
async function windowsDriver() {
  try {
    const { stdout } = await promisify(execFile)('cua-driver.exe', ['--version'], {
      ...opts,
      windowsHide: true,
    })
    return stdout.match(/\b\d+\.\d+(?:\.\d+)?\b/)?.[0] ?? null
  } catch {
    return null
  }
}
export async function cuaReady() {
  if (process.platform === 'win32') return !!(await windowsDriver())
  return process.platform === 'darwin' && (await inspectPermissions()).cuaReady
}
export async function tools(): Promise<Tools> {
  if (process.platform !== 'darwin') {
    const chrome =
      process.platform === 'win32'
        ? [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].some(
            (base) => base && existsSync(join(base, 'Google/Chrome/Application/chrome.exe')),
          )
        : existsSync('/opt/google/chrome/chrome')
    const cua = process.platform === 'win32' ? await windowsDriver() : null
    return { ...inventory(), platform: process.platform, geist: [], cua, cuaReady: !!cua, chrome }
  }
  const chrome = existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
  try {
    const { stdout } = await promisify(execFile)('cua-driver', ['--version'], {
      timeout: 3000,
      maxBuffer: 8192,
    })
    const version = stdout.match(/[0-9]+\.[0-9]+(?:\.[0-9]+)?/)?.[0]
    return { ...inventory(), cua: version ?? '설치됨', chrome, ...(await inspectPermissions()) }
  } catch {
    return { ...inventory(), cua: null, chrome }
  }
}

export function nativeToolNote(app: string, geist = false) {
  return [
    '[Computer Use · 이번 요청에 한함]',
    '대상 앱: ' + app,
    ...(geist
      ? [
          '설치된 Geist 스킬과 geist CLI만 사용합니다. 권한과 대상 앱의 창을 확인하고 해당 창만 조작합니다. 권한이나 로그인이 필요하면 중지하고 보고하세요.',
        ]
      : [
          '네이티브 화면이 꼭 필요한 경우에만 이 앱을 cua-driver CLI로 조작합니다. 다른 앱과 데스크톱 전체를 제어하지 않습니다.',
          process.platform === 'win32'
            ? 'Windows에서 로그인한 사용자와 같은 권한의 창만 조작합니다. 관리자 권한, UAC, 잠금 화면 또는 포커스 전환이 필요하면 중지하고 보고하세요.'
            : '먼저 cua-driver permissions status로 확인합니다. macOS 권한 또는 사용자 로그인이 필요하면 멈추고 보고하세요.',
          'cua-driver describe <tool>로 형식을 확인한 뒤 cua-driver call을 사용합니다. list_windows로 대상 pid와 window_id를 확인하고, 동일 창에만 입력하고 다시 확인합니다.',
        ]),
    '창이 모호하거나 사용자 조작이 감지되면 중지합니다. 승인 없는 외부 발송, 게시, 구매, 삭제를 실행하지 않습니다.',
  ].join('\n')
}

export async function doctor() {
  const installed = await tools()
  return {
    node: process.versions.node,
    pi: ['pi-coding-agent', 'pi-durable'].every((pkg) =>
      existsSync(join(import.meta.dirname, '../node_modules/@earendil-works', pkg, 'dist/index.js')),
    ),
    ...installed,
    desktop:
      existsSync('/Applications/orbit.app/Contents/MacOS/orbit') ||
      existsSync(join(import.meta.dirname, '../.build/orbit.app/Contents/MacOS/orbit')),
  }
}
