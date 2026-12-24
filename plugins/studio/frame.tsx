import { useEffect, useRef, useState } from 'react'
import { useOrbit } from '../../web/ui.tsx'
import { phaseLabels, type Phase, type PageContent } from '../../shared/model.ts'

import { AgentExchange, type Question } from './agent.tsx'
import { liveChannel } from './live.ts'
import { cdn } from './contract.ts'
type Props = {
  dependencies?: string[]
  setup?: import('./contract.ts').Installation
  network?: string[]
  provider?: string
  local?: import('./contract.ts').LocalState
  release?: string
  project: string
  html: string
  page?: PageContent
  preview?: boolean
  extension?: boolean
}
export function AppFrame({
  project,
  html: documentSource,
  dependencies,
  page,
  preview,
  extension,
  local,
  release,
  provider,
  setup,
  network,
}: Props) {
  const { state, execute, go } = useOrbit()
  const frame = useRef<HTMLIFrameElement>(null)
  const port = useRef<MessagePort | null>(null)
  const [status, setStatus] = useState('')
  const [question, ask] = useState<Question>()
  const imports =
    network?.includes(cdn) &&
    dependencies
      ?.map((dep) =>
        dep.endsWith('.css')
          ? '<link rel="stylesheet" href="' + cdn + '/npm/' + dep + '">'
          : '<script src="' + cdn + '/npm/' + dep + '"></script>',
      )
      .join('')
  const html = imports
    ? documentSource.replace(/^(\s*<!doctype[^>]*>)?/i, (m) => m + imports)
    : documentSource
  const frameUrl =
    release && !preview
      ? '/widget-frame?' +
        new URLSearchParams({
          project,
          target: page?.id ?? 'home',
          release,
          access: (network ?? []).join(','),
        })
      : '/widget-frame'
  const pages =
    page || preview
      ? []
      : (state.pages
          ?.filter((p) => p.project === project)
          .map(({ id, name, app, action }) => ({ id, name, app, action })) ?? [])
  const context = {
    project,
    settings: setup?.settings ?? {},
    pages,
    columns: page?.definition.kind === 'board' ? page.definition.columns : undefined,
    instructions: page?.definition.kind === 'prompt' ? page.definition.instructions : undefined,
    items:
      preview && provider === 'coding/threads'
        ? [{ id: 'example', name: '예시 대화' }]
        : preview && provider === 'coding/recent'
          ? [{ id: 'example', name: '예시 작업', status: '완료', phase: 'done' }]
          : page?.definition.kind === 'runs'
            ? page.items.map((row) => ({ ...row, status: phaseLabels[row.phase as Phase] }))
            : (page?.items ?? []),
    state:
      preview && setup
        ? setup.initial
        : page?.definition.kind === 'canvas'
          ? page.items[0]
          : (local?.value ?? {}),
    stateRevision: local?.revision ?? null,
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
  const board = page?.definition.kind === 'board'
  const listing = page?.definition.kind === 'runs' || page?.definition.kind === 'threads'
  useEffect(() => {
    let live: ReturnType<typeof liveChannel> | undefined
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
      if (release && !preview) live = liveChannel(project, id ?? 'home', release, client)
      let sample = latest.current.context
      client.postMessage({ html, context: sample })
      client.onmessage = async ({ data }) => {
        if (!active || !data || typeof data !== 'object') return
        if (typeof data.live === 'string') {
          live?.receive(data.live, data.value)
          if (preview && data.live === 'error' && typeof data.value === 'string')
            setStatus('실행 오류: ' + data.value.slice(0, 250))
          return
        }
        const current = latest.current
        if (typeof data.open === 'string' && current.context.pages.some((p) => p.id === data.open)) {
          current.go('page', data.open)
          return
        }
        if (
          listing &&
          typeof data.open === 'string' &&
          current.context.items.some((r) => (r.thread ?? r.id) === data.open)
        ) {
          current.go('thread', data.open)
          return
        }
        if (!Number.isSafeInteger(data.id)) return
        const reply = (ok: boolean, value?: unknown) => client.postMessage({ reply: data.id, ok, value })
        if (data.request === 'agent') {
          if (
            preview ||
            pending ||
            typeof data.input !== 'string' ||
            !data.input.trim() ||
            data.input.length > 8000
          )
            return reply(false)
          pending = true
          ask({
            prompt: data.input,
            done: (ok, value) => {
              if (!active) return
              pending = false
              reply(ok, value)
              ask(undefined)
            },
          })
          return
        }
        if (data.request && !extension && id && release && !preview) {
          if (pending || typeof data.operation !== 'string' || data.revision !== current.context.revision)
            return reply(false)
          pending = true
          try {
            const output = await current.execute({
              type: 'studio.invoke',
              id,
              release,
              method: data.operation,
              input: data.input ?? null,
              revision: data.revision,
            })
            if (!output) return reply(false)
            const result = JSON.parse(output)
            if (current.context.revision === data.revision) {
              current.context.revision = result.revision
              client.postMessage({ context: current.context })
            }
            reply(true, result.value)
          } catch {
            reply(false)
          } finally {
            pending = false
          }
          return
        }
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
        if (!preview && !extension && !writable && release && data.operation === 'save') {
          if (pending || data.stateRevision !== current.context.stateRevision) return reply(false)
          pending = true
          try {
            const ok = !!(await current.execute({
              type: 'studio.save',
              project,
              page: id,
              release,
              revision: data.stateRevision,
              value: data.input,
            }))
            setStatus(ok ? '저장됨' : '저장되지 않았습니다.')
            reply(ok)
          } finally {
            pending = false
          }
          return
        }
        if (preview) {
          if (data.operation === 'save') sample = { ...sample, state: data.input }
          else if (provider === 'boards/tasks' && data.input) {
            const { item, title, column } = data.input
            const rows = sample.items as PageContent['items']
            if (data.operation === 'add')
              sample = { ...sample, items: [...rows, { id: crypto.randomUUID(), title, column }] }
            else if (data.operation === 'drop')
              sample = { ...sample, items: rows.filter((r) => r.id !== item) }
            else if (data.operation === 'update')
              sample = { ...sample, items: rows.map((r) => (r.id === item ? { ...r, title, column } : r)) }
            else return reply(false)
          } else return reply(false)
          client.postMessage({ context: sample })
          reply(true)
          return
        }
        if (
          !id ||
          pending ||
          data.revision !== current.context.revision ||
          (!extension &&
            !(writable && data.operation === 'save') &&
            !(board && ['add', 'update', 'drop'].includes(data.operation))) ||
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
          ok =
            board && data.operation === 'drop'
              ? !!(await current.execute({
                  type: 'page.drop',
                  id,
                  revision: data.revision,
                  item: input.item,
                }))
              : !!(await current.execute({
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
    node.src = frameUrl
    ask(undefined)
    return () => {
      active = false
      live?.close()
      window.removeEventListener('message', ready)
      port.current?.close()
      port.current = null
    }
  }, [html, id, preview, extension, writable, project, board, listing, release, provider, frameUrl])
  return (
    <div className="canvas-host">
      <iframe
        ref={frame}
        title={preview ? '앱 미리보기' : '앱 화면'}
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
      />
      {question && <AgentExchange question={question} project={project} />}
      {status && <small role="status">{status}</small>}
    </div>
  )
}
