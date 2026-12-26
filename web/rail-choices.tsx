import { useId, useRef } from 'react'
import { Check, Ellipsis } from 'lucide-react'
import { Icon } from './icon.tsx'
import { railChoices, railVisible } from './navigation.tsx'
import { configure, useDevice } from './preferences.ts'

export function RailChoices() {
  const { hidden } = useDevice()
  const trigger = useRef<HTMLButtonElement>(null)
  const menuId = useId()
  return (
    <>
      <Icon ref={trigger} label="사이드바 구성" aria-haspopup="menu" popoverTarget={menuId}>
        <Ellipsis />
      </Icon>
      <div
        id={menuId}
        className="rail-choices"
        popover="auto"
        role="menu"
        aria-label="사이드바 구성"
        onToggle={(e) => {
          if (e.newState !== 'open' || !trigger.current) return
          const node = e.currentTarget
          const rect = trigger.current.getBoundingClientRect()
          const zoom = Number(getComputedStyle(document.documentElement).zoom) || 1
          node.style.left =
            Math.max(6, Math.min(rect.right / zoom + 8, innerWidth / zoom - node.offsetWidth - 6)) + 'px'
          node.style.top =
            Math.max(6, Math.min(rect.top / zoom - 6, innerHeight / zoom - node.offsetHeight - 6)) + 'px'
          node.querySelector('button')?.focus({ preventScroll: true })
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation()
            e.currentTarget.hidePopover()
            trigger.current?.focus()
            return
          }
          if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
          e.preventDefault()
          const rows = [...e.currentTarget.querySelectorAll('button')]
          const at = rows.indexOf(e.target as HTMLButtonElement)
          rows[
            e.key === 'Home'
              ? 0
              : e.key === 'End'
                ? rows.length - 1
                : (at + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length
          ]?.focus()
        }}
      >
        {railChoices().map(({ id, label, icon: Symbol }) => {
          const shown = railVisible(id, hidden)
          return (
            <button
              type="button"
              className="plain"
              key={id}
              role="menuitemcheckbox"
              aria-checked={shown}
              onClick={() => configure({ hidden: { ...hidden, ['nav:' + id]: shown } })}
            >
              <Symbol aria-hidden />
              <span>{label}</span>
              {shown && <Check aria-hidden />}
            </button>
          )
        })}
      </div>
    </>
  )
}
