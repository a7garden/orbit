import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type KeyboardEvent,
} from 'react'
import { Check, ChevronDown } from 'lucide-react'

type Item = { text: string; disabled: boolean; group: string }
// Keep the platform's option/default/required/FormData semantics without opening its picker.
export function Dropdown(props: ComponentPropsWithoutRef<'select'>) {
  const id = useId()
  const field = useRef<HTMLSelectElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const [caption, setCaption] = useState('')
  const [items, setItems] = useState<Item[]>([])
  const [cursor, move] = useState(-1)
  const [invalid, mark] = useState(false)
  const prefix = useRef({ at: 0, text: '' })
  function sync() {
    const el = field.current
    if (!el) return
    setCaption(el.selectedOptions[0]?.label ?? '')
    if (el.validity.valid) mark(false)
  }
  useLayoutEffect(sync)
  useLayoutEffect(() => {
    const form = field.current?.form
    const reset = () => queueMicrotask(sync)
    form?.addEventListener('reset', reset)
    return () => form?.removeEventListener('reset', reset)
  }, [])
  const open = items.length > 0
  function show() {
    const el = field.current!
    trigger.current?.focus({ preventScroll: true })
    if (el.disabled) return
    const rows = Array.from(el.options, (o) => ({
      text: o.label,
      disabled: o.matches(':disabled'),
      group: o.parentElement instanceof HTMLOptGroupElement ? o.parentElement.label : '',
    }))
    if (!rows.length) return
    setItems(rows)
    move(
      el.selectedIndex >= 0 && !rows[el.selectedIndex].disabled
        ? el.selectedIndex
        : rows.findIndex((o) => !o.disabled),
    )
    prefix.current = { at: 0, text: '' }
  }
  function close() {
    popup.current?.hidePopover?.()
    setItems([])
  }
  useLayoutEffect(() => {
    if (!open) return
    const panel = popup.current!
    const button = trigger.current!
    function position() {
      const box = button.getBoundingClientRect()
      const z = Number(getComputedStyle(document.documentElement).zoom) || 1
      const bottom = (innerHeight - box.bottom) / z - 12,
        top = box.top / z - 12
      const above = bottom < Math.min(280, panel.scrollHeight) && top > bottom
      const width = Math.min(Math.max(196, box.width / z), innerWidth / z - 16)
      panel.style.width = width + 'px'
      panel.style.left = Math.max(8, Math.min(box.left / z, innerWidth / z - width - 8)) + 'px'
      panel.style.top = above ? 'auto' : box.bottom / z + 4 + 'px'
      panel.style.bottom = above ? (innerHeight - box.top) / z + 4 + 'px' : 'auto'
      panel.style.maxHeight = Math.min(300, Math.max(72, above ? top : bottom)) + 'px'
      panel.dataset.side = above ? 'top' : 'bottom'
    }
    function outside(e: Event) {
      if (e.target instanceof Node && !panel.contains(e.target) && !button.contains(e.target)) close()
    }
    if (typeof panel.showPopover === 'function') panel.showPopover()
    else panel.removeAttribute('popover')
    position()
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside, true)
    window.addEventListener('resize', position)
    document.addEventListener('scroll', position, true)
    return () => {
      if (panel.isConnected) panel.hidePopover?.()
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside, true)
      window.removeEventListener('resize', position)
      document.removeEventListener('scroll', position, true)
    }
  }, [open])
  useLayoutEffect(() => {
    if (open) document.getElementById(id + '-' + cursor)?.scrollIntoView({ block: 'nearest' })
  }, [cursor, open, id])
  function pick(index: number) {
    const el = field.current!
    const option = el.options[index]
    if (!option || option.matches(':disabled') || el.disabled) return
    close()
    trigger.current?.focus({ preventScroll: true })
    if (el.selectedIndex !== index) {
      el.selectedIndex = index
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
      sync()
    }
  }
  function key(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key === 'Tab') {
      if (open) close()
      return
    }
    if (e.key === 'Escape' && !open) return
    if (e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return
    const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', ' ', 'Escape']
    if (!keys.includes(e.key) && e.key.length !== 1) return
    e.preventDefault()
    e.stopPropagation()
    if (e.key === 'Escape') {
      close()
      return
    }
    if (!open) show()
    if (e.key === 'Enter' || e.key === ' ') {
      if (open) pick(cursor)
      return
    }
    const options = field.current!.options
    const start = open ? cursor : field.current!.selectedIndex
    const delta = e.key === 'ArrowUp' || e.key === 'End' ? -1 : 1
    let i = e.key === 'Home' ? -1 : e.key === 'End' ? 0 : start
    const search = e.key.length === 1
    if (search) {
      const now = Date.now()
      prefix.current = {
        text: (now - prefix.current.at < 650 ? prefix.current.text : '') + e.key.toLowerCase(),
        at: now,
      }
    }
    for (let n = 0; n < options.length; n++) {
      i = (i + delta + options.length) % options.length
      if (
        !options[i].matches(':disabled') &&
        (!search || options[i].label.toLowerCase().startsWith(prefix.current.text))
      ) {
        move(i)
        break
      }
    }
  }
  return (
    <>
      <button
        type="button"
        className={'orbit-picker ' + (props.className ?? '')}
        ref={trigger}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={props['aria-label']}
        aria-invalid={invalid || undefined}
        aria-required={props.required}
        aria-activedescendant={open && cursor >= 0 ? id + '-' + cursor : undefined}
        disabled={props.disabled}
        onKeyDown={key}
        onClick={() => (open ? close() : show())}
      >
        <span className="truncate">{caption || '선택'}</span>
        <ChevronDown size={13} />
      </button>
      <select
        {...props}
        className="picker-field"
        ref={field}
        hidden
        aria-hidden
        tabIndex={-1}
        onInvalid={(e) => {
          e.preventDefault()
          mark(true)
          trigger.current?.focus()
        }}
      />
      {open && (
        <div
          ref={popup}
          className="picker-menu"
          popover="manual"
          role="listbox"
          id={id}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.stopPropagation()
            e.preventDefault()
          }}
        >
          {items.map((item, i) => (
            <div key={i}>
              {item.group && item.group !== items[i - 1]?.group && (
                <div className="picker-group">{item.group}</div>
              )}
              <div
                id={id + '-' + i}
                role="option"
                aria-selected={field.current?.selectedIndex === i}
                aria-disabled={item.disabled}
                data-cursor={cursor === i}
                onPointerMove={() => {
                  if (!item.disabled) move(i)
                }}
                onClick={() => pick(i)}
              >
                <span>{item.text}</span>
                {field.current?.selectedIndex === i && <Check size={14} />}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  )
}
