import { Braces, FileText, ImagePlus, Monitor, Paperclip, Plus, X } from 'lucide-react'
import { mac } from '../../web/device.tsx'
import { useId, useRef } from 'react'
import { Icon } from '../../web/ui.tsx'

export function AddMenu({
  onOpen,
  attach,
  insert,
  native,
  disabled,
}: {
  onOpen: () => void
  attach: (files: File[]) => void
  insert: () => void
  native?: () => void
  disabled: boolean
}) {
  const id = useId()
  const panel = useRef<HTMLDivElement>(null)
  const images = useRef<HTMLInputElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  function pick(input: HTMLInputElement) {
    const files = Array.from(input.files ?? [])
    input.value = ''
    if (files.length) attach(files)
  }
  return (
    <>
      <Icon
        className="icon composer-add"
        label="메시지에 추가"
        aria-haspopup="menu"
        popoverTarget={id}
        disabled={disabled}
        onClick={(e) => {
          onOpen()
          const menu = panel.current!
          const rect = e.currentTarget.getBoundingClientRect()
          const zoom = Number(getComputedStyle(document.documentElement).zoom) || 1
          menu.style.left = Math.max(6, Math.min(rect.left / zoom, innerWidth / zoom - 216)) + 'px'
          const editor = e.currentTarget.closest('.editor')!.getBoundingClientRect()
          const top = editor.top / zoom >= 152 ? editor.top : rect.top
          menu.style.bottom = (innerHeight - top) / zoom + 6 + 'px'
          menu.style.maxHeight = Math.max(48, top / zoom - 12) + 'px'
        }}
      >
        <Plus />
      </Icon>
      <input
        hidden
        type="file"
        multiple={!mac}
        aria-label="첨부할 이미지"
        accept="image/png,image/jpeg,image/webp"
        ref={images}
        onChange={(e) => pick(e.currentTarget)}
      />
      <input
        hidden
        type="file"
        multiple
        aria-label="첨부할 텍스트 파일"
        accept="text/*,.md,.csv,.json,.jsonl,.yaml,.yml,.log,.toml,.xml,.js,.ts,.tsx,.jsx,.py,.swift,.rs,.go,.sh"
        ref={picker}
        onChange={(e) => pick(e.currentTarget)}
      />
      <div
        className="composer-menu"
        ref={panel}
        id={id}
        role="menu"
        aria-label="메시지에 추가"
        popover="auto"
        onToggle={(e) => {
          if (e.newState === 'open') e.currentTarget.querySelector('button')?.focus({ preventScroll: true })
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape' || e.key === 'Tab') {
            e.stopPropagation()
            e.currentTarget.hidePopover()
            return
          }
          const items = Array.from(e.currentTarget.querySelectorAll('button'))
          const i = items.indexOf(document.activeElement as HTMLButtonElement)
          const next = new Map([
            ['ArrowDown', i + 1],
            ['ArrowUp', i - 1],
            ['Home', 0],
            ['End', items.length - 1],
          ]).get(e.key)
          if (next === undefined) return
          e.preventDefault()
          items[(next + items.length) % items.length].focus()
        }}
        onClickCapture={(e) => {
          if (e.target instanceof Element && e.target.closest('button')) e.currentTarget.hidePopover()
        }}
      >
        <button className="plain" role="menuitem" onClick={() => images.current?.click()}>
          <ImagePlus />
          이미지 첨부
        </button>
        <button className="plain" role="menuitem" onClick={() => picker.current?.click()}>
          <Paperclip />
          텍스트 파일 첨부
        </button>
        <button className="plain" role="menuitem" onClick={insert}>
          <Braces />
          코드 블록 삽입
        </button>
        {native && (
          <button className="plain" role="menuitem" onClick={native}>
            <Monitor />
            Mac 앱 조작 요청
          </button>
        )}
      </div>
    </>
  )
}

export function Addition({
  label,
  native,
  open,
  remove,
  disabled,
  children,
}: {
  label: string
  native?: boolean
  open?: () => void
  remove: () => void
  disabled?: boolean
  children: string
}) {
  return (
    <span className="message-addition">
      <button
        type="button"
        className="plain"
        disabled={!open}
        onClick={open}
        aria-label={label}
        data-tip={label}
      >
        {native ? <Monitor /> : <FileText />}
        <span className="truncate">{children}</span>
      </button>
      <Icon
        label={native ? 'Mac 앱 조작 요청 해제' : `${children} 첨부 취소`}
        onClick={remove}
        disabled={disabled}
      >
        <X />
      </Icon>
    </span>
  )
}
