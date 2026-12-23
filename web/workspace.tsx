import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowLeftRight,
  Columns2,
  Rows2,
  PanelTopClose,
  Plus,
  X,
  MessagesSquare,
  Files,
  FolderClosed,
  Ellipsis,
} from 'lucide-react'
import {
  address,
  arrange,
  destinations,
  restore,
  type Destination,
  type LayoutAction,
  type Layout,
} from '../shared/layout.ts'
import type { View } from '../shared/model.ts'
import { Context, Icon, useOrbit } from './ui.tsx'
import { Body } from './screens.tsx'
import { preference } from './device.tsx'
import './workspace.css'

function load(key: string): unknown {
  try {
    return JSON.parse(preference(key) ?? 'null')
  } catch {
    return null
  }
}
const symbols = { project: FolderClosed, thread: MessagesSquare, page: Files }

function Surface({
  target,
  active,
  activate,
}: {
  target: Destination
  active: boolean
  activate: () => void
}) {
  const root = useOrbit()
  const [depth, extend] = useState(100)
  const [data, set] = useState<View>()
  const [error, fail] = useState(false)
  const chat = target.page === 'thread'
  // The root API window follows the URL. A second chat has an independent history cursor.
  useEffect(() => {
    if (!chat || active) return
    const abort = new AbortController()
    fetch('/api/state?' + new URLSearchParams({ thread: target.id, limit: String(depth) }), {
      headers: { 'X-Orbit-Client': '1' },
      signal: abort.signal,
    })
      .then(async (r) => {
        if (!r.ok) throw Error()
        return (await r.json()) as View
      })
      .then((view) => {
        if (!abort.signal.aborted) {
          set(view)
          fail(false)
        }
      })
      .catch(() => {
        if (!abort.signal.aborted) fail(true)
      })
    return () => abort.abort()
  }, [chat, active, target.id, depth, root.state])
  const secondary = chat && !active
  const state = secondary && data ? { ...root.state, runs: data.runs, earlier: data.earlier } : root.state
  return (
    <section
      className={'ws-surface' + (active ? ' focused' : '')}
      aria-label={target.label + ' 작업 영역'}
      onPointerDownCapture={activate}
      onFocusCapture={activate}
    >
      <Context.Provider
        value={{
          ...root,
          state,
          page: target.page,
          current: target.id,
          passive: !active,
          earlier: secondary ? () => extend((v) => v + 100) : root.earlier,
        }}
      >
        {secondary && error ? (
          <p role="alert">대화를 다시 열어 주세요.</p>
        ) : secondary && !data ? (
          <p className="empty">대화 불러오는 중…</p>
        ) : (
          <Body />
        )}
      </Context.Provider>
    </section>
  )
}

export function ProjectWorkspace({
  project,
  focusSurface,
}: {
  project: string
  focusSurface: (page: Destination['page'], id: string) => void
}) {
  const { state, page, current } = useOrbit()
  const storage = `workspace:1:${state.mode}:${project}`
  const available = destinations(state, project)
  const here = page + '/' + current
  const [saved, save] = useState<unknown>(() => load(storage))
  const [menu, show] = useState<'open' | 'manage'>()
  const [query, search] = useState('')
  const [drag, setDrag] = useState('')
  const container = useRef<HTMLDivElement>(null)
  const toolbar = useRef<HTMLDivElement>(null)
  const grid = useRef<HTMLDivElement>(null)
  const [width, measure] = useState(0)
  const valid = available.has(here)
  const layout = restore(saved, available, here)
  const { tabs, visible, focus, ratio, axis } = layout
  const split = visible.length === 2
  const stacked = axis === 'rows' || width < 690
  const key = JSON.stringify(layout)
  useLayoutEffect(() => {
    if (!valid) return
    if (JSON.stringify(saved) !== key) save(layout)
    preference(storage, key)
    toolbar.current
      ?.querySelector('[aria-current=page]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [key, storage, valid])
  useLayoutEffect(() => {
    const node = container.current
    if (!node) return
    const observe = new ResizeObserver(() => measure(node.clientWidth))
    observe.observe(node)
    measure(node.clientWidth)
    return () => observe.disconnect()
  }, [valid])
  useEffect(() => {
    if (!menu) return
    const close = (e: PointerEvent) => {
      if (!toolbar.current?.contains(e.target as Node)) show(undefined)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') show(undefined)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', escape)
    }
  }, [menu])
  if (!valid) return <Body />
  function change(action: LayoutAction) {
    const next = arrange(layout, action)
    const to = available.get(next.focus)
    if (!to) return
    show(undefined)
    save(next)
    if (next.focus !== here) focusSurface(to.page, to.id)
  }
  const order = tabs.indexOf(focus)
  const other = tabs.findLast((k) => k !== focus) ?? [...available.keys()].find((k) => k !== focus)
  function separate(direction: Layout['axis']) {
    if (!other) return
    change({ type: 'split', axis: direction, key: split ? undefined : other })
  }
  function open(which: typeof menu) {
    search('')
    show(menu === which ? undefined : which)
  }
  return (
    <div className="ws" ref={container}>
      <div className="ws-toolbar" ref={toolbar}>
        <div
          className="ws-tabs"
          aria-label="작업 탭"
          onDragOver={(e) => {
            if (drag) e.preventDefault()
          }}
          onDrop={(e) => {
            if (drag) {
              e.preventDefault()
              change({ type: 'move', key: drag, before: null })
              setDrag('')
            }
          }}
        >
          {tabs.map((k) => {
            const t = available.get(k)!,
              Symbol = symbols[t.page]
            return (
              <div
                key={k}
                className={'ws-tab' + (k === here ? ' selected' : visible.includes(k) ? ' visible' : '')}
                draggable
                onDragStart={(e) => {
                  setDrag(k)
                  e.dataTransfer.effectAllowed = 'move'
                  e.dataTransfer.setData('text/plain', k)
                }}
                onDragEnd={() => setDrag('')}
                onDrop={(e) => {
                  if (!drag) return
                  e.preventDefault()
                  e.stopPropagation()
                  const box = e.currentTarget.getBoundingClientRect()
                  change({
                    type: 'move',
                    key: drag,
                    before: e.clientX < box.left + box.width / 2 ? k : (tabs[tabs.indexOf(k) + 1] ?? null),
                  })
                  setDrag('')
                }}
              >
                <button
                  className="plain"
                  aria-current={k === here ? 'page' : undefined}
                  title={t.label}
                  onClick={() => change({ type: 'open', key: k })}
                >
                  <Symbol />
                  <span className="truncate">{t.label}</span>
                </button>
                {tabs.length > 1 && (
                  <Icon label={t.label + ' 작업 탭 닫기'} onClick={() => change({ type: 'close', key: k })}>
                    <X />
                  </Icon>
                )}
              </div>
            )
          })}
        </div>
        <Icon label="작업 탭 열기" aria-expanded={menu === 'open'} onClick={() => open('open')}>
          <Plus />
        </Icon>
        {split ? (
          <Icon label="분할 해제" onClick={() => change({ type: 'join' })}>
            <PanelTopClose />
          </Icon>
        ) : (
          <Icon label="작업 영역 분할" disabled={!other} onClick={() => separate('columns')}>
            {stacked ? <Rows2 /> : <Columns2 />}
          </Icon>
        )}
        <Icon label="작업 영역 관리" aria-expanded={menu === 'manage'} onClick={() => open('manage')}>
          <Ellipsis />
        </Icon>
        {menu === 'open' && (
          <div className="ws-pop" role="dialog" aria-label="작업 탭 선택">
            <input
              type="search"
              autoFocus
              value={query}
              placeholder="프로젝트에서 찾기"
              aria-label="작업 탭 검색"
              onChange={(e) => search(e.target.value)}
            />
            {[...available.values()]
              .filter((t) => t.label.toLowerCase().includes(query.trim().toLowerCase()))
              .map((t) => {
                const k = address(t),
                  Symbol = symbols[t.page]
                return (
                  <div className="ws-pick" key={k}>
                    <button className="plain" onClick={() => change({ type: 'open', key: k })}>
                      <Symbol />
                      <span className="truncate">{t.label}</span>
                    </button>
                    {k !== focus && (
                      <Icon
                        label={t.label + ' 옆에 열기'}
                        onClick={() => change({ type: 'split', axis, key: k })}
                      >
                        {stacked ? <Rows2 /> : <Columns2 />}
                      </Icon>
                    )}
                  </div>
                )
              })}
          </div>
        )}
        {menu === 'manage' && (
          <div className="ws-pop" role="dialog" aria-label="배치 옵션">
            <button
              className="plain"
              disabled={!order}
              onClick={() => change({ type: 'move', key: focus, before: tabs[order - 1] })}
            >
              탭 왼쪽으로 이동
            </button>
            <button
              className="plain"
              disabled={order === tabs.length - 1}
              onClick={() => change({ type: 'move', key: focus, before: tabs[order + 2] ?? null })}
            >
              탭 오른쪽으로 이동
            </button>
            <button className="plain" disabled={!other || width < 690} onClick={() => separate('columns')}>
              <Columns2 />
              좌우 분할
            </button>
            <button className="plain" disabled={!other} onClick={() => separate('rows')}>
              <Rows2 />
              상하 분할
            </button>
            {split && (
              <button className="plain" onClick={() => change({ type: 'swap' })}>
                <ArrowLeftRight />
                위치 교환
              </button>
            )}
            <button className="plain" onClick={() => change({ type: 'reset' })}>
              현재 탭만 남기기
            </button>
          </div>
        )}
      </div>
      <div
        className={'ws-grid' + (split ? ' divided' : '')}
        ref={grid}
        style={
          split
            ? {
                [stacked ? 'gridTemplateRows' : 'gridTemplateColumns']:
                  `minmax(0,${ratio}fr) 6px minmax(0,${100 - ratio}fr)`,
              }
            : undefined
        }
      >
        {visible.flatMap((k, i) => [
          i === 1 && (
            <div
              className="ws-handle"
              key="handle"
              role="separator"
              aria-label="작업 영역 크기"
              aria-valuenow={ratio}
              aria-valuemin={25}
              aria-valuemax={75}
              aria-orientation={stacked ? 'horizontal' : 'vertical'}
              tabIndex={0}
              onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
              onPointerMove={(e) => {
                if (!e.currentTarget.hasPointerCapture(e.pointerId) || !grid.current) return
                const box = grid.current.getBoundingClientRect()
                change({
                  type: 'resize',
                  ratio:
                    100 * (stacked ? (e.clientY - box.top) / box.height : (e.clientX - box.left) / box.width),
                })
              }}
              onDoubleClick={() => change({ type: 'resize', ratio: 50 })}
              onKeyDown={(e) => {
                if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) return
                e.preventDefault()
                change({
                  type: 'resize',
                  ratio: ratio + (['ArrowRight', 'ArrowDown'].includes(e.key) ? 5 : -5),
                })
              }}
            />
          ),
          <Surface
            key={k}
            target={available.get(k)!}
            active={here === k}
            activate={() => {
              if (here !== k) change({ type: 'open', key: k })
            }}
          />,
        ])}
      </div>
    </div>
  )
}
