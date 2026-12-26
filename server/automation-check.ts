import { spawn } from 'node:child_process'
import { lstatSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { InputError } from './input-error.ts'

const unavailable = () => new InputError('자동화 사전 검사를 실행할 수 없습니다. 호스트 설정을 확인하세요.')

// Only the host operator can provision an executable. No shell, project cwd, request data or output capture.
export async function checkAutomation(id: string, seconds: number, signal: AbortSignal) {
  const directory = process.env.ORBIT_CHECKS_DIR
  if (
    !directory ||
    !isAbsolute(directory) ||
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id) ||
    !Number.isInteger(seconds) ||
    seconds < 1 ||
    seconds > 120 ||
    !process.getuid ||
    signal.aborted
  )
    throw unavailable()
  const file = join(directory, id)
  for (const entry of [directory, file]) {
    const stat = lstatSync(entry, { throwIfNoEntry: false })
    if (
      !stat ||
      stat.uid !== process.getuid() ||
      stat.mode & 0o022 ||
      !(entry === directory ? stat.isDirectory() : stat.isFile() && stat.mode & 0o100)
    )
      throw unavailable()
  }
  return new Promise<boolean>((resolve, reject) => {
    const child = spawn(file, [], {
      cwd: directory,
      detached: true,
      stdio: 'ignore',
      env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: process.env.HOME },
    })
    let stopped = false
    function stop() {
      stopped = true
      if (child.pid) {
        try {
          process.kill(-child.pid, 'SIGKILL')
        } catch {
          child.kill('SIGKILL')
        }
      }
    }
    const timer = setTimeout(stop, seconds * 1000)
    signal.addEventListener('abort', stop, { once: true })
    function clean() {
      clearTimeout(timer)
      signal.removeEventListener('abort', stop)
    }
    child.once('error', () => {
      clean()
      reject(unavailable())
    })
    child.once('close', (code) => {
      clean()
      if (stopped || (code !== 0 && code !== 1)) reject(unavailable())
      else resolve(code === 0)
    })
  })
}
