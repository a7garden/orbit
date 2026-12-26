import { useLayoutEffect } from 'react'
import { mac } from './device.tsx'

export function SidebarToggleIcon({ side = 'left' }: { side?: 'left' | 'right' }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="sidebar-toggle-svg">
      <rect x="1.5" y="3.5" width="13" height="9" rx="2.2" stroke="currentColor" strokeWidth="1.4" />
      {side === 'left' ? (
        <path d="M3.7 3.5H6V12.5H3.7A2.2 2.2 0 0 1 1.5 10.3V5.7A2.2 2.2 0 0 1 3.7 3.5Z" fill="currentColor" />
      ) : (
        <path
          d="M12.3 3.5H10V12.5H12.3A2.2 2.2 0 0 0 14.5 10.3V5.7A2.2 2.2 0 0 0 12.3 3.5Z"
          fill="currentColor"
        />
      )}
    </svg>
  )
}

// WKWebView does not implement Electron's app-region CSS. Publish the visible
// parts of every title strip together so unmounting one cannot clear another.
export function useNativeGrip() {
  useLayoutEffect(() => {
    const bridge = mac
    if (!bridge) return
    const bars = '.topbar, .dock-header, .sidebar-header-row'
    const controls =
      'button, input, select, textarea, a, [role="button"], [role="tab"], [draggable="true"], [contenteditable], .ws-tab, .titlebar-left, .ws-toolbar, .sidebar-resizer'
    let frame = 0
    let previous = ''
    const watched = new Set<Element>()
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure)
    }
    const resize = new ResizeObserver(schedule)
    const measure = () => {
      frame = 0
      const regions: number[][] = []
      const next = new Set<Element>([document.documentElement])
      const strips = [...document.querySelectorAll(bars)]
      const blocked = !!document.querySelector('dialog[open]:not(.utility-layer)')
      for (const strip of strips) {
        next.add(strip)
        if (blocked || strip.closest('[inert]')) continue
        const box = strip.getBoundingClientRect()
        if (!box.width || !box.height || box.top >= 54 || box.bottom <= 0) continue
        const top = Math.max(0, box.top)
        const bottom = Math.min(54, box.bottom)
        const end = Math.min(innerWidth, box.right)
        let left = Math.max(76, box.left)
        const gaps = [...strip.querySelectorAll(controls), ...document.querySelectorAll('.titlebar-left')]
          .map((el) => {
            next.add(el)
            return el.getBoundingClientRect()
          })
          .filter((r) => r.width && r.bottom > top && r.top < bottom)
          .sort((a, b) => a.left - b.left)
        const add = (right: number) => {
          if (right - left < 6) return
          const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2)
          if (hit?.closest(bars) === strip && !hit.closest(controls)) regions.push([left, top, right, bottom])
        }
        for (const gap of gaps) {
          add(Math.min(end, gap.left))
          left = Math.max(left, gap.right)
          if (left >= end) break
        }
        add(end)
      }
      for (const el of watched)
        if (!next.has(el)) {
          resize.unobserve(el)
          watched.delete(el)
        }
      for (const el of next)
        if (!watched.has(el)) {
          resize.observe(el)
          watched.add(el)
        }
      const payload = { grips: regions, viewport: innerWidth }
      const key = JSON.stringify(payload)
      if (key !== previous) {
        previous = key
        void bridge.postMessage(payload).catch(() => {
          previous = ''
        })
      }
    }
    const changes = new MutationObserver((records) => {
      if (
        records.some(
          ({ target, addedNodes, removedNodes }) =>
            (target instanceof Element &&
              (target.matches('.app, .stage-shell, dialog, .titlebar-left') || target.closest(bars))) ||
            [...addedNodes, ...removedNodes].some(
              (n) =>
                n instanceof Element && (n.matches(bars + ', dialog') || n.querySelector(bars + ', dialog')),
            ),
        )
      )
        schedule()
    })
    changes.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['open', 'inert', 'class'],
    })
    document.addEventListener('transitionend', schedule)
    measure()
    return () => {
      changes.disconnect()
      resize.disconnect()
      cancelAnimationFrame(frame)
      document.removeEventListener('transitionend', schedule)
    }
  }, [])
}
