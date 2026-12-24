import type { WebFacet } from '../../web/host.ts'
import { AppFrame } from './frame.tsx'
export default {
  kind: {
    canvas: ({ page }) => (
      <>
        <p className="hint">다른 앱으로 열면 이 데이터에 새 화면을 적용합니다.</p>
        <pre className="copy">{JSON.stringify(page.items[0], null, 2)}</pre>
      </>
    ),
    extension: ({ page }) =>
      page.definition.kind === 'extension' ? (
        page.definition.html ? (
          <AppFrame key={page.id} project={page.project} page={page} html={page.definition.html} extension />
        ) : (
          <>
            <p>확장이 꺼져 있습니다. 호스트에서 {page.app} 확장을 다시 연결하세요.</p>
            <pre className="copy">{JSON.stringify(page.items, null, 2)}</pre>
          </>
        )
      ) : null,
  },
} satisfies WebFacet
