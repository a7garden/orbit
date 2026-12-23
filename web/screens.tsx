import { pages, type Screen } from '../shared/plugins.ts'
import { webHost } from './host.ts'
import { useOrbit } from './ui.tsx'
export const labels = {
  setup: '시작 안내',
  ...Object.fromEntries(pages.map((p) => [p.id, p.title])),
} as Record<Screen | 'setup', string>
export function Body() {
  const { state, current, page, go } = useOrbit()
  if (page === 'setup') return null
  return (
    webHost.get('page', page).render(state, current) ?? (
      <div className="empty">
        <h2>항목을 찾을 수 없습니다.</h2>
        <button onClick={() => go('inbox')}>받은함으로</button>
      </div>
    )
  )
}
