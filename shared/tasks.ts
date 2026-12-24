export type Task = { label: string; status: 'pending' | 'running' | 'done' | 'failed' | 'skipped' }
// Only public, explicitly labelled checklists. Ignore samples in fenced code.
export function readTasks(text: string) {
  let fence = '',
    reading = false
  let tasks: Task[] = []
  for (const line of text.split(/\r?\n/)) {
    if (fence) {
      if (line.trim().startsWith(fence)) fence = ''
      continue
    }
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})/)?.[1]
    if (marker) {
      fence = marker
      reading = false
      continue
    }
    if (/^\s*(?:#{1,6} )?(?:\[작업 목록\]|작업 목록|TODO):?\s*$/i.test(line)) {
      reading = true
      tasks = []
      continue
    }
    if (!reading || !line.trim()) continue
    const match = line.match(/^\s*[-*] \[([ xX>!-])\] +(.{1,180})$/u)
    if (!match || tasks.length >= 32) {
      reading = false
      continue
    }
    const [, symbol, label] = match
    if (label.trim())
      tasks.push({
        label: label.trim(),
        status:
          symbol === ' '
            ? 'pending'
            : symbol === '>'
              ? 'running'
              : symbol === '!'
                ? 'failed'
                : symbol === '-'
                  ? 'skipped'
                  : 'done',
      })
  }
  return tasks
}
