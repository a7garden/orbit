import type { WebFacet } from '../../web/host.ts'
import { History, Inbox } from 'lucide-react'
import type { View } from '../../shared/model.ts'
import { Operations } from './operations.tsx'
function inboxBadge(state: View) {
  const awaiting = state.runs.filter((r) => r.phase === 'approval').length
  const pendingOffers = state.runs.reduce(
    (sum, r) => sum + (r.offers?.filter((o) => o.status === 'pending').length ?? 0),
    0,
  )
  const needsYou = awaiting + pendingOffers
  const unread = state.runs.filter((r) => r.unread).length

  return needsYou ? '확인 필요 ' + needsYou + '건' : unread ? '읽지 않은 보고 ' + unread + '건' : undefined
}

export default {
  page: {
    inbox: { icon: Inbox, badge: inboxBadge, render: () => <Operations history={false} /> },
    history: { icon: History, render: () => <Operations history /> },
  },
} satisfies WebFacet
