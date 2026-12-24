import { useEffect, useRef, useState } from 'react'
import { useOrbit } from '../../web/ui.tsx'
import { phaseLabels, type Phase, type PageContent } from '../../shared/model.ts'

import { AgentExchange, type Question } from './agent.tsx'
import { liveChannel } from './live.ts'
import { cdn } from './contract.ts'
type Props = {
  methods?: import('./contract.ts').Capabilities['methods']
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
  methods,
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
  const spec = preview
    ? JSON.stringify({ methods, provider, initial: setup?.initial, settings: setup?.settings })
    : ''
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
    if (!preview) port.current?.postMessage({ context: JSON.parse(snapshot) })
  }, [snapshot, preview])
  const id = page?.id
  const writable = page?.definition.kind === 'canvas'
  const board = page?.definition.kind === 'board'
  const listing = page?.definition.kind === 'runs' || page?.definition.kind === 'threads'
  useEffect(() => {
    let live: ReturnType<typeof liveChannel> | undefined
    let active = true,
      pending = false
    let trialKey = ''
    async function trial(body: unknown) {
      const res = await fetch('/api/studio/trial', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Orbit-Client': '1' },
        body: JSON.stringify(body),
      })
      if (!res.ok) throw Error()
      return res.json()
    }
    const cleanup = () => {
      if (trialKey) void trial({ key: trialKey, close: true }).catch(() => {})
    }
    async function ready(e: MessageEvent) {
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
      appearance.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme', 'class'],
      })
      syncAppearance()
      if (release && !preview) live = liveChannel(project, id ?? 'home', release, client)
      const sample = latest.current.context
      if (preview) {
        try {
          const result = await trial({ spec: JSON.parse(spec) })
          trialKey = result.key
          if (!active) {
            cleanup()
            return
          }
          client.postMessage({
            html,
            context: {
              ...result.context,
              view: 'preview',
              preview: true,
              items: sample.items.length ? sample.items : result.context.items,
            },
          })
        } catch {
          if (active) setStatus('미리보기를 열지 못했습니다. 다시 시도하세요.')
          return
        }
      } else client.postMessage({ html, context: sample })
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
        if (preview) {
          if (pending || data.request === 'agent') return reply(false)
          pending = true
          try {
            const result = await trial({
              key: trialKey,
              message: { operation: data.operation, input: data.input, request: data.request },
            })
            if (result.context)
              client.postMessage({ context: { ...result.context, view: 'preview', preview: true } })
            reply(true, result.value)
          } catch {
            reply(false)
            setStatus('미리보기 작업에 실패했습니다. 입력과 코드를 확인하세요.')
          } finally {
            pending = false
          }
          return
        }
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
            const output = await current.execute(
              data.request === 'rows'
                ? {
                    type: 'studio.rows',
                    id,
                    release,
                    revision: data.revision,
                    table: data.operation,
                    query: data.input,
                  }
                : {
                    type: 'studio.invoke',
                    id,
                    release,
                    method: data.operation,
                    input: data.input ?? null,
                    revision: data.revision,
                  },
            )
            if (!output) return reply(false)
            const result = JSON.parse(output)
            if (result.revision !== data.revision && current.context.revision === data.revision) {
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
    function syncAppearance() {
      const root = document.documentElement
      port.current?.postMessage({
        appearance: {
          dark: root.dataset.theme === 'dark',
          reduce: root.classList.contains('less-motion'),
        },
      })
    }
    const appearance = new MutationObserver(syncAppearance)
    window.addEventListener('message', ready)
    const node = frame.current!
    node.src = frameUrl
    ask(undefined)
    return () => {
      active = false
      cleanup()
      live?.close()
      appearance.disconnect()
      window.removeEventListener('message', ready)
      port.current?.close()
      port.current = null
    }
  }, [html, id, preview, extension, writable, project, board, listing, release, provider, frameUrl, spec])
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
