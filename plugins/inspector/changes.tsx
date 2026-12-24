import { useEffect, useState } from 'react'
import type { FileDelta } from '../../server/git.ts'
import { CopyText } from '../../web/reply.tsx'

export function Changes({
  project,
  revision,
  open,
}: {
  project: string
  revision: number
  open: (path: string) => void
}) {
  const [result, set] = useState<{ rows: FileDelta[]; truncated: boolean } | null>()
  useEffect(() => {
    const controller = new AbortController()
    set(undefined)
    void fetch('/api/project-changes?' + new URLSearchParams({ id: project }), {
      headers: { 'X-Orbit-Client': '1' },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw Error()
        const value = await response.json()
        if (!controller.signal.aborted) set(value)
      })
      .catch(() => {
        if (!controller.signal.aborted) set(null)
      })
    return () => controller.abort()
  }, [project, revision])
  if (!result)
    return (
      <p role="status" className="hint">
        {result === null
          ? 'Git 변경 내역을 읽지 못했습니다. 저장소와 폴더를 확인하세요.'
          : '변경 내역 확인 중…'}
      </p>
    )
  return (
    <div className="git-changes">
      <p className="hint">프로젝트 전체 · 숨김 경로 제외</p>
      {!result.rows.length && <p>표시할 변경이 없습니다.</p>}
      {(['worktree', 'index', 'new'] as const).map((area) => {
        const rows = result.rows.filter((row) => row.area === area)
        return (
          rows.length > 0 && (
            <section key={area}>
              <h3>
                {{ index: '스테이징됨', worktree: '작업 폴더', new: '새 파일' }[area]} · {rows.length}
              </h3>
              {rows.map((row) => (
                <div className="file-entry" key={row.path}>
                  <button
                    type="button"
                    className="plain truncate"
                    title={row.path}
                    onClick={() => open(row.path)}
                  >
                    {row.path}
                  </button>
                  {row.added !== null && (
                    <code>
                      +{row.added} −{row.removed}
                    </code>
                  )}
                  <CopyText text={row.path} label="상대 경로 복사" />
                </div>
              ))}
            </section>
          )
        )
      })}
      {result.truncated && <p>처음 500개만 표시합니다.</p>}
    </div>
  )
}
