import type { Run } from '../../shared/model.ts'

// Only one face is visible. A transient operation must not obscure a decision,
// and a completed turn must not occupy the composer indefinitely.
const priority = [
  'connection',
  'error',
  'attention',
  'voice',
  'mode',
  'draft',
  'transfer',
  'resume',
  'run',
  'queue',
  'tasks',
] as const
export type Slot = (typeof priority)[number]

export function runExpiry(run?: Pick<Run, 'phase' | 'finished'>) {
  return run?.phase === 'done' && run.finished ? run.finished + 5000 : 0
}

export function showRun(run: Pick<Run, 'phase' | 'finished' | 'resume_at'>, now: number) {
  switch (run.phase) {
    case 'queued':
      return !run.resume_at
    case 'starting':
    case 'running':
    case 'failed':
    case 'uncertain':
      return true
    default:
      return runExpiry(run) > now
  }
}

export type Selection = { page: Slot | null; decision: string }

type Faces = Partial<Record<Slot, { detail?: unknown; summary?: string }>>

export function capsuleLayout(faces: Faces, selection: Selection, decision: string) {
  const slots = priority.filter((key) => faces[key])
  const pages = slots.filter((key) => faces[key]?.detail)
  const primary = slots[0]
  // Reopen only for new requests. A manual collapse survives unrelated updates.
  let retained = selection.page
  if (decision && selection.decision !== decision && pages.includes('attention')) retained = 'attention'
  if (retained && !pages.includes(retained)) retained = null

  // Keep the input mounted during a network failure; expose retry/dismiss first.
  const urgent = primary === 'connection' || primary === 'error'
  const page = urgent && retained !== primary ? null : retained
  const key = page ?? primary
  const compactNav = pages.length <= 3
  const shortcuts = urgent
    ? []
    : pages.filter((slot) => slot !== key && (page ? compactNav : !!faces[slot]?.summary)).slice(0, 2)
  return { slots, pages, primary, retained, page, key, urgent, compactNav, shortcuts }
}
