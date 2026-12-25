import { Circle, CircleCheck, CircleDot, CircleX, CircleMinus } from 'lucide-react'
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
  return (
    <ul className="task-dock" aria-label="작업 목록">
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
  )
}
