import { execFile, fork, type ChildProcess } from 'node:child_process'
import { promisify } from 'node:util'
import { resolve } from 'node:path'
import { cpSync, mkdirSync } from 'node:fs'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { Roam } from './roam.ts'

const root = fileURLToPath(new URL('../', import.meta.url))

// A dedicated Pi, not the user's default Pi. Keep startup output private:
// the CLI may print a one-use sign-in link. It reports readiness separately via IPC.
export async function launchRoam(directory: string, env: NodeJS.ProcessEnv = process.env) {
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  cpSync(resolve(root, 'roam'), resolve(directory, 'plugins/orbit.bridge'), { recursive: true })
  const child = fork(
    resolve(root, 'node_modules/@earendil-works/pi-roam/dist/pi-roam.js'),
    ['server', '--dir', directory, '--port', '0'],
    {
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      env,
      execArgv: [],
    },
  )
  try {
    const port = await new Promise<number>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Pi Roam 시작 시간 초과')), 60000)
      const finish = () => clearTimeout(timeout)
      child.once('error', (e) => {
        finish()
        reject(e)
      })
      child.once('exit', (code) => {
        finish()
        reject(new Error('Pi Roam 시작 실패: ' + code))
      })
      child.on('message', (event: { kind: string; port: number }) => {
        if (event.kind === 'listening') {
          finish()
          resolve(event.port)
        }
      })
    })
    const api = new Roam(directory)
    if (!(await api.ping())) throw new Error('orbit.bridge를 로드할 수 없습니다.')
    // Readiness of the socket precedes the providers' model/default declarations.
    // Ask their owners to settle before creating a session that inherits them.
    try {
      await promisify(execFile)(
        process.execPath,
        [
          resolve(root, 'node_modules/@earendil-works/pi-roam/dist/pi-roam.js'),
          'config',
          'check',
          '--dir',
          directory,
          '--json',
        ],
        { env, timeout: 30000 },
      )
    } catch {
      throw new Error('Pi Roam의 pi.json 및 models.json 설정을 확인하세요.')
    }
    return { api, port, close: () => terminate(child) }
  } catch (error) {
    await terminate(child)
    throw error
  }
}

async function terminate(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null || !child.pid) return
  const exited = once(child, 'exit')
  const timer = setTimeout(() => child.kill('SIGKILL'), 10000)
  child.kill('SIGTERM')
  try {
    await exited
  } finally {
    clearTimeout(timer)
  }
}
