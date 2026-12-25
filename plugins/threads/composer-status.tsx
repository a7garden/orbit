import { type ReactNode } from 'react'
import {
  Archive,
  CalendarClock,
  CircleAlert,
  Clock3,
  Info,
  ListChecks,
  LoaderCircle,
  MessageCircleQuestion,
  Mic,
  Pause,
  ShieldCheck,
  WifiOff,
  X,
} from 'lucide-react'
import type { Run, Thread } from '../../shared/model.ts'
import type { PendingQuestion } from '../../shared/interaction.ts'
import { taskProgress, type Task } from '../../shared/tasks.ts'
import type { ReplyStatus } from '../../web/reply.tsx'
import { Review, Time, useOrbit } from '../../web/ui.tsx'
import { RunImages } from '../../web/message-images.tsx'
import { TaskDock } from '../../web/task-dock.tsx'
import { QuestionPrompt } from './question.tsx'
import { ResumeActions, useRunFace } from './run-bar.tsx'
import type { VoicePhase } from './dictation.tsx'
import { Capsule, type Face } from './capsule.tsx'
import type { Slot } from './capsule-state.ts'

type Props = {
  thread: Thread
  latest?: Run
  stopping: boolean
  tools: boolean
  live?: ReplyStatus
  questions: PendingQuestion[]
  awaiting: Run[]
  scheduled: Run[]
  queued: Run[]
  tasks: Task[]
  voice: VoicePhase
  finishVoice: () => void
  problem?: string
  transfer: string
  notice: { message: string; failed: boolean }
  dismiss: () => void
  clearDraft?: () => void
  redirect?: (text: string) => void
  jump: () => void
  children: ReactNode
}

export function ComposerStatus({
  thread: t,
  latest,
  stopping,
  tools,
  live,
  questions,
  awaiting,
  scheduled,
  queued,
  tasks,
  voice,
  finishVoice,
  problem,
  transfer,
  notice,
  dismiss,
  clearDraft,
  redirect,
  jump,
  children,
}: Props) {
  const { state, connected, refresh, execute, busy, go, focus, passive, error, clear, sheet } = useOrbit()
  const room = t.kind === 'room'
  const faces: Partial<Record<Slot, Face>> = {}
  const count = questions.length + awaiting.length
  const decision = [...questions, ...awaiting].map((item) => item.id).join(':')
  const run = useRunFace(latest, live, tools, stopping, jump)
  if (!connected && !passive)
    faces.connection = {
      label: '재연결 중…',
      icon: WifiOff,
      tone: 'warn',
      action: <button onClick={refresh}>다시 연결</button>,
      detail: <p>서버에 다시 연결하는 중입니다.</p>,
    }
  if (error && !sheet && !passive)
    faces.error = {
      label: error,
      shortLabel: '오류',
      icon: CircleAlert,
      tone: 'red',
      action: (
        <button aria-label="닫기" onClick={clear}>
          <X size={14} />
        </button>
      ),
      detail: <p>{error}</p>,
    }
  if (count)
    faces.attention = {
      label: questions.length ? (questions[0].kind === 'tool' ? '도구 실행 승인' : '답변 대기') : '승인 대기',
      icon: questions.length && questions[0].kind !== 'tool' ? MessageCircleQuestion : ShieldCheck,
      tone: 'warn',
      meta: count > 1 ? count : undefined,
      summary: String(count),
      detail: (
        <>
          {questions.map((q) => (
            <QuestionPrompt key={q.id} question={q} />
          ))}
          {awaiting.map((r) => (
            <div className="request chat-approval orbit-enter" data-turn={r.id} tabIndex={-1} key={r.id}>
              <div className="request-head">
                <div className="line">
                  <b>{r.title || '실행 승인 요청'}</b>
                </div>
                <Time at={r.created} />
              </div>
              <RunImages run={r} />
              <p className="request-prompt copy">{r.prompt}</p>
              <Review
                run={r}
                redirect={
                  redirect &&
                  !room &&
                  !r.automation &&
                  !r.native_app &&
                  !r.isolated &&
                  !r.connector &&
                  !r.imageSlots?.length
                    ? () => {
                        redirect(r.prompt)
                      }
                    : undefined
                }
              />
            </div>
          ))}
        </>
      ),
    }
  if (voice !== 'idle')
    faces.voice = {
      label:
        voice === 'listening' ? '음성 입력 중' : voice === 'stopping' ? '음성 인식 중…' : '음성 입력 준비 중',
      icon: voice === 'listening' ? Mic : LoaderCircle,
      spinning: voice !== 'listening',
      tone: 'red',
      action:
        voice !== 'stopping' ? (
          <button onClick={finishVoice}>{voice === 'listening' ? '마치기' : '취소'}</button>
        ) : undefined,
    }

  if (t.archived)
    faces.mode = {
      label: room ? '보관된 단체방입니다.' : '보관한 대화입니다.',
      icon: Archive,
      detail: <p>복원하면 대화를 이어갈 수 있습니다.</p>,
      action: (
        <button
          disabled={busy}
          onClick={() =>
            void execute(
              room
                ? { type: 'room.archive', id: t.id, revision: t.roomRevision!, archived: false }
                : t.kind === 'project'
                  ? { type: 'session.archive', id: t.id, archived: false }
                  : { type: 'staff.archive', id: t.id, archived: false },
            )
          }
        >
          대화 복원
        </button>
      ),
    }
  else if (t.paused)
    faces.mode = {
      label: '일시 정지',
      icon: Pause,
      tone: 'warn',
      detail: <p>일시 정지된 대화입니다. 재개하면 메시지를 보낼 수 있습니다.</p>,
      action: (
        <button
          disabled={busy}
          onClick={() => void execute({ type: 'thread.pause', id: t.id, paused: false })}
        >
          대화 재개
        </button>
      ),
    }
  else if (state.mode === 'offline')
    faces.mode = {
      label: '관리 전용 모드',
      icon: WifiOff,
      tone: 'warn',
      detail: <p>관리 전용 모드입니다. Pi를 연결하면 대화를 실행할 수 있습니다.</p>,
      action: <button onClick={() => go('settings')}>실행 환경 보기</button>,
    }
  const message = problem || notice.message
  const failed = !!problem || notice.failed
  if (message)
    faces.draft = {
      label: message,
      shortLabel: failed ? '확인 필요' : '알림',
      icon: failed ? CircleAlert : Info,
      tone: failed ? 'red' : 'muted',
      detail: <p>{message}</p>,
      action: clearDraft ? (
        <button onClick={clearDraft}>초안 비우기</button>
      ) : !problem ? (
        <button aria-label="닫기" onClick={dismiss}>
          <X size={14} />
        </button>
      ) : undefined,
    }
  if (transfer) faces.transfer = { label: transfer, icon: LoaderCircle, spinning: true }
  if (scheduled.length)
    faces.resume = {
      icon: CalendarClock,
      tone: 'warn',
      label: '사용 한도 대기',
      meta: new Date(scheduled[0].resume_at!).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      action:
        scheduled.length === 1 ? (
          <button
            className="capsule-defer"
            disabled={busy}
            onClick={() =>
              void execute({ type: 'queue.defer', id: scheduled[0].id, reset: scheduled[0].resume_at! })
            }
          >
            15분 미루기
          </button>
        ) : undefined,
      detail: scheduled.map((r) => <ResumeActions key={r.id} run={r} />),
    }
  if (run && !questions.length) faces.run = run
  if (queued.length) {
    const held = queued.some((r) => r.queue_item === 2)
    faces.queue = {
      icon: Clock3,
      label: held ? '전송 보류' : '전송 대기',
      tone: held ? 'warn' : 'muted',
      meta: queued.length,
      summary: String(queued.length),
      detail: children,
    }
  }
  if (tools && tasks.length && latest && (latest.phase !== 'done' || run)) {
    const progress = taskProgress(tasks)
    faces.tasks = {
      icon: ListChecks,
      label: '작업 목록',
      meta: progress,
      summary: progress,
      detail: (
        <TaskDock
          tasks={tasks.map((task) =>
            !['starting', 'running'].includes(latest.phase) && task.status === 'running'
              ? { ...task, status: latest.phase === 'failed' ? 'failed' : 'pending' }
              : task,
          )}
        />
      ),
    }
  }
  const target = awaiting.some((r) => r.id === focus)
    ? 'attention'
    : queued.some((r) => r.id === focus)
      ? 'queue'
      : scheduled.some((r) => r.id === focus)
        ? 'resume'
        : undefined
  return <Capsule faces={faces} decision={decision} target={target} focus={focus} passive={passive} />
}
