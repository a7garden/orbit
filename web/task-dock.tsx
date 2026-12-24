import { Circle, CircleCheck, CircleDot, CircleX, CircleMinus, ChevronRight, ListChecks } from 'lucide-react'
import { useState } from 'react'
import type { Task } from '../shared/tasks.ts'

const marks = {
  pending: Circle,
  running: CircleDot,
  done: CircleCheck,
  failed: CircleX,
  skipped: CircleMinus,
}
const labels = { pending: '대기', running: '진행 중', done: '완료', failed: '실패', skipped: '건너뜀' }
export function TaskDock({ tasks }: { tasks: Task[] }) {
  const finished = tasks.every((t) => t.status === 'done' || t.status === 'skipped')
  const [expanded, toggle] = useState<boolean>()
  const open = expanded ?? !finished
  if (!tasks.length) return null
  return (
    <div className="task-dock orbit-enter">
      <button type="button" className="plain" aria-expanded={open} onClick={() => toggle(!open)}>
        <ListChecks size={16} />
        작업 목록
        <span aria-live="polite">
          {tasks.filter((t) => t.status === 'done').length}/{tasks.length}
        </span>
        <ChevronRight size={14} />
      </button>
      <div className="task-body" inert={!open}>
        <ul>
          {tasks.map((t, i) => {
            const Mark = marks[t.status]
            return (
              <li key={i} data-status={t.status}>
                <Mark size={14} role="img" aria-label={labels[t.status]} />
                <span>{t.label}</span>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}
