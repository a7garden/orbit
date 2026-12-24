import { useEffect, useRef, useState } from 'react'
import { useOrbit } from '../../web/ui.tsx'
import type { PageContent } from '../../shared/model.ts'

type Props = { project: string; html: string; page?: PageContent; preview?: boolean; extension?: boolean }
export function AppFrame({ project, html, page, preview, extension }: Props) {
  const { state, execute, go } = useOrbit()
  const frame = useRef<HTMLIFrameElement>(null)
  const port = useRef<MessagePort | null>(null)
  const [status, setStatus] = useState('')
  const pages =
    page || preview
      ? []
      : (state.pages
          ?.filter((p) => p.project === project)
          .map(({ id, name, app, action }) => ({ id, name, app, action })) ?? [])
  const context = {
    project,
    pages,
    items: page?.items ?? [],
    state: page?.definition.kind === 'canvas' ? page.items[0] : {},
    revision: page?.revision,
    preview: !!preview,
    view: preview
      ? 'preview'
      : extension
        ? 'extension'
        : !page
          ? 'home'
          : page.definition.kind === 'canvas'
            ? 'canvas'
            : 'page',
  }
  const latest = useRef({ context, execute, go })
  const snapshot = JSON.stringify(context)
  useEffect(() => {
    latest.current = { context, execute, go }
  })
  useEffect(() => {
    port.current?.postMessage({ context: JSON.parse(snapshot) })
  }, [snapshot])
  const id = page?.id
  const writable = page?.definition.kind === 'canvas'
  useEffect(() => {
    let active = true,
      pending = false
    function ready(e: MessageEvent) {
      if (
        e.source !== frame.current?.contentWindow ||
        e.origin !== 'null' ||
        e.data !== 'orbit:ready' ||
        e.ports.length !== 1 ||
        port.current
      )
        return
      const client = e.ports[0]
      port.current = client
      client.postMessage({ html, context: latest.current.context })
      client.onmessage = async ({ data }) => {
        if (!active || !data || typeof data !== 'object') return
        const current = latest.current
        if (typeof data.open === 'string' && current.context.pages.some((p) => p.id === data.open)) {
          current.go('page', data.open)
          return
        }
        if (!Number.isSafeInteger(data.id)) return
        const reply = (ok: boolean, value?: unknown) => client.postMessage({ reply: data.id, ok, value })
        if (data.request) {
          if (
            !extension ||
            !id ||
            pending ||
            typeof data.operation !== 'string' ||
            !/^[a-z][a-z0-9-]{0,47}$/.test(data.operation)
          )
            return reply(false)
          pending = true
          try {
            const response = await fetch('/api/extensions/' + id + '/' + data.operation, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'X-Orbit-Client': '1' },
              body: JSON.stringify(data.input),
            })
            reply(response.ok, (await response.json()).value)
          } catch {
            reply(false)
          } finally {
            pending = false
          }
          return
        }
        if (preview) {
          if (data.operation === 'save')
            client.postMessage({ context: { ...current.context, state: data.input } })
          reply(data.operation === 'save')
          return
        }
        if (
          !id ||
          pending ||
          data.revision !== current.context.revision ||
          (!extension && (!writable || data.operation !== 'save')) ||
          typeof data.operation !== 'string'
        ) {
          reply(false)
          return
        }
        pending = true
        setStatus('저장 중…')
        let ok = false
        try {
          const input = JSON.parse(JSON.stringify(data.input))
          ok = !!(await current.execute({
            type: 'page.apply',
            id,
            revision: data.revision,
            operation: data.operation,
            input,
          }))
        } catch {
          ok = false
        }
        if (!active) return
        pending = false
        reply(ok)
        setStatus(ok ? '저장됨' : '저장되지 않았습니다. 최신 내용을 확인하세요.')
      }
    }
    window.addEventListener('message', ready)
    const node = frame.current!
    node.src = '/widget-frame'
    return () => {
      active = false
      window.removeEventListener('message', ready)
      port.current?.close()
      port.current = null
    }
  }, [html, id, preview, extension, writable, project])
  return (
    <div className="canvas-host">
      <iframe
        ref={frame}
        title={preview ? '앱 미리보기' : '앱 화면'}
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
      />
      {status && <small role="status">{status}</small>}
    </div>
  )
}
