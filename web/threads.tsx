import { useState } from 'react'
import { Plus, ArrowUpRight, Check, X, Pencil } from 'lucide-react'
import { active, type BotOffer } from '../shared/model.ts'
import { Avatar, useOrbit, Icon } from './ui.tsx'
import { Mark } from './marks.tsx'

export function OfferCard({ offer: o }: { offer: BotOffer }) {
  const { state, busy, execute, edit, go } = useOrbit()
  const created = state.threads.find((t) => t.id === o.bot)
  const name = created?.name ?? o.name
  const project = created ? created.project : o.project
  const pending = o.status === 'pending'
  const duplicate = pending && state.threads.some((t) => t.kind === 'staff' && t.name === name)
  return (
    <section className={'offer' + (pending ? '' : ' resolved')} aria-label={name + ' 봇 제안'}>
      <div className="offer-head">
        <Mark value={created ? created.icon : o.icon} seed={name} />
        <div>
          <b>{name}</b>
          <small>{project ?? '봇 전용 폴더'}</small>
        </div>
        {pending ? (
          <span>봇 제안</span>
        ) : created ? (
          <button className="plain" onClick={() => go('thread', created.id)}>
            <Check />
            생성됨
            <ArrowUpRight />
          </button>
        ) : (
          <small>거절됨</small>
        )}
      </div>
      {pending && (
        <>
          <p className="copy">{o.role}</p>
          {duplicate && <small>이미 같은 이름의 봇이 있습니다. 이름을 수정하세요.</small>}
          <div className="offer-actions">
            <button
              className="plain"
              disabled={busy}
              onClick={() => void execute({ type: 'offer.dismiss', id: o.id })}
            >
              <X />
              거절
            </button>
            <button disabled={busy} onClick={() => edit({ kind: 'staff', offer: o })}>
              <Pencil />
              수정
            </button>
            <button
              disabled={busy || duplicate}
              className="primary"
              onClick={() => void execute({ type: 'offer.accept', id: o.id })}
            >
              <Plus />봇 만들기
            </button>
          </div>
        </>
      )}
    </section>
  )
}

export function Team() {
  const { state, go, edit } = useOrbit()
  const bots = state.threads.filter((t) => t.kind === 'staff' && !t.main && !t.archived)
  return (
    <section>
      <h3>
        하위 봇 {bots.length > 0 && <span className="count-pill">{bots.length}</span>}
        <Icon label="하위 봇 추가" onClick={() => edit({ kind: 'staff' })}>
          <Plus />
        </Icon>
      </h3>
      {bots.length > 0 ? (
        <div className="crew-chips">
          {bots.map((t) => {
            const isRunning = state.runs.some((r) => r.thread === t.id && active(r.phase))
            const isWaiting = state.runs.some((r) => r.thread === t.id && r.phase === 'approval')
            return (
              <button
                key={t.id}
                className="crew-chip"
                title={t.project ? t.name + ' · ' + t.project : t.name}
                onClick={() => go('thread', t.id)}
              >
                <Avatar thread={t} />
                <span className="truncate">{t.name}</span>
                {isRunning ? (
                  <span className="pulse" aria-label="실행 중" />
                ) : isWaiting ? (
                  <span className="dot-approval" aria-label="승인 대기" />
                ) : null}
              </button>
            )
          })}
        </div>
      ) : (
        <small>대화에서 역할을 설명하면 전담 봇 제안을 받을 수 있습니다.</small>
      )}
    </section>
  )
}
