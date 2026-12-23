import { ExternalLink } from 'lucide-react'
import { useOrbit } from './ui.tsx'
import { useDevice } from './preferences.ts'
import { useState, type ReactNode } from 'react'

const waiting = new Map<string, string>()
export function takeLink(id: string) {
  const url = waiting.get(id)
  waiting.delete(id)
  return url
}
export function WebLink({ href, children }: { href: string; children: ReactNode }) {
  const { current, page, state } = useOrbit()
  const { links } = useDevice()
  const [choose, ask] = useState(false)
  let url: URL
  try {
    url = new URL(href)
  } catch {
    return children
  }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return children
  function inside() {
    if (!current) return
    waiting.set(current, url.href)
    window.dispatchEvent(new CustomEvent('orbit-panel', { detail: 'browser' }))
    window.dispatchEvent(new CustomEvent('orbit-link', { detail: current }))
    ask(false)
  }
  const external = (
    <a href={url.href} target="_blank" title={url.href} rel="noreferrer noopener">
      {choose ? '외부에서 열기' : children}
      <ExternalLink size={12} />
    </a>
  )
  if (
    links === 'external' ||
    page !== 'thread' ||
    !current ||
    !state.threads.some((t) => t.id === current && !t.archived)
  )
    return external
  return (
    <>
      <button
        className="plain inline-link"
        title={url.href}
        onClick={() => (links === 'ask' ? ask(!choose) : inside())}
      >
        {children}
      </button>
      {choose && (
        <>
          {' '}
          {external}{' '}
          <button className="plain inline-link" onClick={inside}>
            Orbit에서 열기
          </button>
        </>
      )}
    </>
  )
}
