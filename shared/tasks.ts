export type Task = { label: string; status: 'pending' | 'running' | 'done' | 'failed' | 'skipped' }
type Block = { start: number; end: number; tasks: Task[] }

const status: Record<string, Task['status']> = {
  ' ': 'pending',
  x: 'done',
  X: 'done',
  '>': 'running',
  '!': 'failed',
  '-': 'skipped',
}
const prefixes = { pending: '대기', running: '진행', done: '완료', failed: '실패', skipped: '건너뜀' }

// One parser for model progress, the composer and stored answers. Only fold
// explicit checklists; preserve prose, fenced examples and unsupported rows.
export function taskBlocks(text: string, streaming = false) {
  const blocks: Block[] = []
  if (!/작업 목록|TODO/i.test(text)) return blocks
  let fence = ''
  let current: Block | undefined
  for (const { 0: raw, index } of text.matchAll(/[^\n]*\n|[^\n]+$/g)) {
    const line = raw.trimEnd()
    if (fence) {
      const close = line.match(/^ {0,3}(`{3,}|~{3,})$/)?.[1]
      if (close?.startsWith(fence)) fence = ''
      continue
    }
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})/)?.[1]
    if (marker) {
      fence = marker
      current = undefined
      continue
    }
    if (/^ {0,3}(?:#{1,6}\s+)?(?:\[작업 목록\]|작업 목록|\[TODO\]|TODO):?$/i.test(line)) {
      current = { start: index, end: index + raw.length, tasks: [] }
      continue
    }
    if (!current || !line.trim()) continue
    const row = line.match(/^ {0,3}[-*+]\s+\[([ xX>!-])\]\s+(.{1,180})$/u)
    if (!row || current.tasks.length >= 32) {
      // Avoid flashing "- [>" while an explicit checklist is streaming.
      if (
        streaming &&
        index + raw.length === text.length &&
        /^ {0,3}[-*+]\s*(?:\[(?:[ xX>!-]\]?)?)?$/.test(line)
      ) {
        current.end = text.length
      } else current = undefined
      continue
    }
    const state = status[row[1]]
    const label = row[2].trim()
    const prefix = prefixes[state] + ' · '
    current.tasks.push({
      status: state,
      label: label.startsWith(prefix) ? label.slice(prefix.length) : label,
    })
    if (current.tasks.length === 1) blocks.push(current)
    current.end = index + raw.length
  }
  if (streaming && current && !current.tasks.length) blocks.push(current)
  return blocks
}

export function readTasks(text: string) {
  return taskBlocks(text).at(-1)?.tasks ?? []
}

export function withoutTasks(text: string, blocks: Block[]) {
  if (!blocks.length) return text
  let start = 0
  const prose = []
  for (const block of blocks) {
    prose.push(text.slice(start, block.start))
    start = block.end
  }
  return [...prose, text.slice(start)].join('\n').trim()
}

export function taskPreview(text: string) {
  const blocks = taskBlocks(text)
  if (!blocks.length) return text
  return (
    withoutTasks(text, blocks) ||
    blocks
      .at(-1)!
      .tasks.map((t) => t.label)
      .join(' · ')
  )
}

export function taskProgress(tasks: Task[]) {
  return tasks.filter((t) => t.status === 'done' || t.status === 'skipped').length + '/' + tasks.length
}
