import { useLayoutEffect, type RefObject } from 'react'
import { mac } from './device.tsx'

export function SidebarToggleIcon({ side = 'left' }: { side?: 'left' | 'right' }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="sidebar-toggle-svg">
      <rect x="1.5" y="3.5" width="13" height="9" rx="2.2" stroke="currentColor" strokeWidth="1.4" />
      {side === 'left' ? (
        <path
          d="M3.7 3.5H6V12.5H3.7A2.2 2.2 0 0 1 1.5 10.3V5.7A2.2 2.2 0 0 1 3.7 3.5Z"
          fill="currentColor"
        />
      ) : (
        <path
          d="M12.3 3.5H10V12.5H12.3A2.2 2.2 0 0 0 14.5 10.3V5.7A2.2 2.2 0 0 0 12.3 3.5Z"
          fill="currentColor"
        />
      )}
    </svg>
  )
}

export function useNativeGrip(nodeRef: RefObject<HTMLElement | null>, active: boolean) {
  useLayoutEffect(() => {
    const node = nodeRef.current
    const bridge = mac
    if (!bridge || !node || !active) return
    const sync = () => {
      const box = node.getBoundingClientRect()
      void bridge.postMessage({ grip: [box.left, box.right] }).catch(() => {})
    }
    const resize = new ResizeObserver(sync)
    resize.observe(node)
    resize.observe(document.documentElement)
    sync()
    return () => {
      resize.disconnect()
      void bridge.postMessage({ grip: [0, 0] }).catch(() => {})
    }
  }, [nodeRef, active])
}
