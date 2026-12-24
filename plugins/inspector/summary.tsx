import { GitBranch, Monitor } from 'lucide-react'
import { useOrbit } from '../../web/ui.tsx'
import { useResource } from '../../web/resource.ts'
import { openChanges } from '../../web/links.tsx'
import { usePi } from '../../web/pi-controls.tsx'
import { forThread } from '../../shared/preferences.ts'
import { modelContext } from '../../shared/pi.ts'
import type { Target } from '../../web/host.ts'
import type { RepoState } from '../../server/git.ts'

export function ContextSummary({ thread, project }: Target) {
  const { state, edit } = useOrbit()
  const { data } = usePi()
  const latest = state.latest?.find((row) => row.thread === thread?.id)
  const repo = useResource<RepoState | null>(
    project ? 'project-git?' + new URLSearchParams({ id: project.id }) : undefined,
    project?.folder + ':' + latest?.created + ':' + latest?.phase,
  )?.data
  const showGit = state.tools?.localShell || state.tools?.canEnableShell
  const stats = thread && state.usage?.[thread.id]
  const context = thread && modelContext(data, forThread(state, thread).model, stats, thread.thinking)
  const usage = state.quota
  return (
    <section className="context-summary">
      <h3>실행 환경</h3>
      <div>
        <Monitor size={14} />
        <span className="truncate">{location.hostname === '127.0.0.1' ? '이 기기' : location.hostname}</span>
        {state.tools?.platform && <small>{state.tools.platform}</small>}
      </div>
      {project && repo && (
        <div>
          <GitBranch size={14} />
          <span title={repo.branch ?? undefined} className="truncate">
            {repo.branch || 'Git'}
          </span>
          {showGit ? (
            <button className="plain" onClick={() => openChanges(project.id)}>
              변경 파일 {repo.changed}
            </button>
          ) : (
            <small>변경 파일 {repo.changed}</small>
          )}
        </div>
      )}
      {thread && state.mode !== 'offline' && (stats || usage) && (
        <button type="button" className="plain context-usage" onClick={() => edit({ kind: 'usage', thread })}>
          {context && context.used != null && context.capacity > 0 && (
            <span>
              컨텍스트 <b>{Math.round((100 * context.used) / context.capacity)}% 사용</b>
            </span>
          )}
          {usage?.windows.map((w, i) => (
            <span key={i}>
              Codex ·{' '}
              {w.minutes % 1440 === 0
                ? w.minutes / 1440 + '일'
                : w.minutes % 60 === 0
                  ? w.minutes / 60 + '시간'
                  : w.minutes + '분'}
              <b>
                {w.resetAt <= Date.now() ? '갱신 확인 필요' : Number((100 - w.used).toFixed(1)) + '% 남음'}
              </b>
            </span>
          ))}
          <small>사용량 상세</small>
        </button>
      )}
    </section>
  )
}
