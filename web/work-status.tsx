import { railState } from '../shared/sidebar.ts'
import { Status } from './kit.tsx'
import { text } from './locale.ts'

export function WorkStatus({ status }: { status: string }) {
  const tone =
    status === railState.approval
      ? 'warning'
      : status === railState.input
        ? 'info'
        : status === railState.review
          ? 'danger'
          : status === railState.done
            ? 'success'
            : 'neutral'
  return (
    <Status tone={tone} busy={status === railState.running}>
      {text(status)}
    </Status>
  )
}
