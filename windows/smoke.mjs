import { fork } from 'node:child_process'
import { join } from 'node:path'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
const root = join(import.meta.dirname, 'dist/win-unpacked/resources/runtime')
const data = mkdtempSync(join(tmpdir(), 'orbit-check-'))
const port = 47823
const child = fork(join(root, 'server/main.ts'), ['--data', data, '--port', String(port), '--pi'], {
  execPath: join(root, 'node.exe'),
  cwd: root,
  execArgv: [],
})
const exit = once(child, 'exit')
const timer = setTimeout(() => child.kill(), 60000)
try {
  const ready = new Promise((resolve) => {
    child.on('message', (data) => {
      if (data?.ready !== undefined) resolve([data])
    })
  })
  const [message] = await Promise.race([ready, exit])
  assert.equal(message?.ready, port)
  const response = await fetch('http://127.0.0.1:' + port + '/')
  assert.equal(response.status, 200)
  assert.match(await response.text(), /<html/i)
  child.send('shutdown')
  assert.deepEqual(await exit, [0, null])
} finally {
  clearTimeout(timer)
  if (child.exitCode === null && !child.signalCode) {
    child.kill()
    await exit
  }
  rmSync(data, { recursive: true, force: true })
}
