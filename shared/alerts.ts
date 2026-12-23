import type { AlertRun as Run } from './model.ts'
export function alertFor(run: Run) {
  if (run.phase === 'approval' || run.phase === 'uncertain') return run.phase
  if (run.phase === 'queued' && run.resume_at) return 'limit'
  if (run.phase === 'failed') return run.automation ? 'automationError' : 'failed'
  if (run.phase === 'done') return run.automation ? 'automation' : 'done'
}
export function duringQuietHours(now: string, from: string, to: string) {
  return from === to || (from < to ? now >= from && now < to : now >= from || now < to)
}
export function alertId(r: Run) {
  return r.id + ':' + r.phase + ':' + (r.resume_at ?? '')
}
