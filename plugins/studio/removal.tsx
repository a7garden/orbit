import { useState } from 'react'
import { Dialog, useOrbit } from '../../web/ui.tsx'
import type { Library, AppRelease } from './contract.ts'
import { AppIcon } from './icons.tsx'
import type { WorkPage } from '../../shared/model.ts'

export function RemovePage({ item, close }: { item: WorkPage; close: () => void }) {
  const { execute, busy, error } = useOrbit()
  return (
    <Dialog title={item.name + ' 삭제'} close={close}>
      <p>
        {item.project}에서 이 앱과 기록을 휴지통으로 옮깁니다. 다른 프로젝트와 앱 목록에는 영향을 주지
        않습니다.
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="app-options">
        <button onClick={close}>취소</button>
        <button
          disabled={busy}
          onClick={async () => {
            if (await execute({ type: 'page.remove', id: item.id, revision: item.revision })) close()
          }}
        >
          휴지통으로 이동
        </button>
      </div>
    </Dialog>
  )
}
export function ProjectTrash({ project, close }: { project: string; close: () => void }) {
  const { state, busy, execute, error } = useOrbit()
  const [pending, confirm] = useState('')
  const rows = state.trash?.filter((p) => p.project === project) ?? []
  return (
    <Dialog title={project + ' · 앱 휴지통'} close={close}>
      {!rows.length && <p>삭제한 앱이 없습니다.</p>}
      {rows.map((p) => (
        <div key={p.id} className="studio-entry">
          <span>
            {p.name}
            <small>{new Date(p.removed).toLocaleString()}</small>
          </span>
          {pending === p.revision ? (
            <>
              <strong>기록도 지워집니다.</strong>
              <button onClick={() => confirm('')}>취소</button>
              <button
                disabled={busy}
                onClick={() => void execute({ type: 'trash.purge', id: p.id, revision: p.revision })}
              >
                영구 삭제 확인
              </button>
            </>
          ) : (
            <>
              <button
                disabled={busy}
                onClick={() => void execute({ type: 'trash.restore', id: p.id, revision: p.revision })}
              >
                복구
              </button>
              <button className="plain" onClick={() => confirm(p.revision)}>
                영구 삭제
              </button>
            </>
          )}
        </div>
      ))}
      {error && <p role="alert">{error}</p>}
    </Dialog>
  )
}
function Archived({ entry, token, project }: { entry: AppRelease; token: string; project: string }) {
  const { execute, busy } = useOrbit()
  const [confirm, set] = useState(false)
  const args = { project, release: entry.id, token }
  return (
    <div className="studio-entry">
      <AppIcon icon={entry.icon ?? entry.app} />
      <span>{entry.name}</span>
      {confirm ? (
        <>
          <strong>모든 버전을 지울까요?</strong>
          <button onClick={() => set(false)}>취소</button>
          <button disabled={busy} onClick={() => void execute({ type: 'studio.purge', ...args })}>
            영구 삭제 확인
          </button>
        </>
      ) : (
        <>
          <button disabled={busy} onClick={() => void execute({ type: 'studio.restore', ...args })}>
            목록 복구
          </button>
          {entry.app.startsWith('app-') && (
            <button className="plain" onClick={() => set(true)}>
              영구 삭제
            </button>
          )}
        </>
      )}
    </div>
  )
}
export function Archives({ project, library }: { project: string; library: Library }) {
  if (!library.archived.length) return null
  return (
    <details className="app-package">
      <summary>목록에서 삭제한 앱 · {library.archived.length}</summary>
      {library.archived.map(({ token, app, action }) => {
        const entry = library.releases.find((r) => r.app === app && r.action === action)
        return entry && <Archived key={token} entry={entry} token={token} project={project} />
      })}
    </details>
  )
}
export function Archive({
  project,
  library,
  id,
  close,
}: {
  project: string
  library: Library
  id: string
  close: () => void
}) {
  const { execute, busy } = useOrbit()
  const [confirm, set] = useState(false)
  const item = library.releases.find((r) => r.id === id)
  if (!item || library.archived.some((r) => r.app === item.app && r.action === item.action)) return null
  const latest = library.releases.find((r) => r.app === item.app && r.action === item.action)!
  return confirm ? (
    <div className="studio-entry">
      <span>모든 프로젝트의 앱 추가 목록에서 지웁니다. 이미 설치한 앱과 기록은 유지됩니다.</span>
      <button onClick={() => set(false)}>취소</button>
      <button
        disabled={busy}
        onClick={async () => {
          if (await execute({ type: 'studio.archive', project, release: latest.id })) close()
        }}
      >
        목록에서 삭제 확인
      </button>
    </div>
  ) : (
    <button className="plain" onClick={() => set(true)}>
      앱 목록에서 삭제
    </button>
  )
}
