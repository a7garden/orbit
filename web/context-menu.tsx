import { useEffect, useEffectEvent } from 'react'
import { configure, currentDevice, requestTerminal } from './preferences.ts'
import { sessionTabs } from '../shared/session-tabs.ts'
import { useWindowTabs } from './workspace.tsx'
import { useOrbit } from './ui.tsx'

export type Action = [string, () => unknown, startGroup?: boolean]

function deviceAction(field: 'hidden' | 'muted', key: string): Action {
  const next = !currentDevice()[field][key]
  const label =
    field === 'hidden' ? (next ? '사이드바에서 숨기기' : '사이드바에 표시') : next ? '알림 끄기' : '알림 켜기'
  return [label, () => configure({ [field]: { ...currentDevice()[field], [key]: next } }), true]
}
let dismiss: (() => void) | undefined

// Keep menus inside the active modal. A manual popover is not clipped by scroll containers.
export function openMenu(event: MouseEvent, actions: (Action | [string, URL, startGroup?: boolean])[]) {
  event.preventDefault()
  dismiss?.()
  if (!actions.length || !(event.target instanceof Element)) return
  const opener = document.activeElement
  const menu = document.createElement('div')
  menu.popover = 'manual'
  menu.className = 'orbit-context'
  menu.role = 'menu'
  const controller = new AbortController()
  const options = { capture: true, signal: controller.signal }
  function close(restore = false) {
    controller.abort()
    menu.remove()
    dismiss = undefined
    if (restore && opener instanceof HTMLElement) opener.focus({ preventScroll: true })
  }
  dismiss = close
  const items = actions.map(([label, run, startGroup]) => {
    if (startGroup) menu.append(document.createElement('hr'))
    const item = run instanceof URL ? document.createElement('a') : document.createElement('button')
    if (item instanceof HTMLButtonElement) item.type = 'button'
    item.className = 'plain'
    item.role = 'menuitem'
    item.textContent = label
    if (run instanceof URL) {
      if (
        !(item instanceof HTMLAnchorElement) ||
        !['http:', 'https:'].includes(run.protocol) ||
        run.username ||
        run.password
      )
        throw new Error('Invalid external link')
      item.href = run.href
      item.title = run.href
      item.target = '_blank'
      item.rel = 'noreferrer noopener'
      item.onclick = () => {
        setTimeout(() => close(true), 0)
      }
    } else
      item.onclick = async () => {
        close(true)
        try {
          await run()
        } catch {
          window.dispatchEvent(
            new CustomEvent('orbit-warning', {
              detail: '작업을 완료하지 못했습니다. 클립보드 권한을 확인하세요.',
            }),
          )
        }
      }
    menu.append(item)
    return item
  })
  ;(event.target.closest('dialog[open]') ?? document.body).append(menu)
  menu.showPopover()
  const rect = event.target.getBoundingClientRect()
  const mouse = event.clientX || event.clientY
  const scale = Number(document.documentElement.style.zoom) || 1
  const bounds = menu.getBoundingClientRect()
  menu.style.left =
    Math.max(4, Math.min(mouse ? event.clientX : rect.left, innerWidth - bounds.width - 5)) / scale + 'px'
  menu.style.top =
    Math.max(4, Math.min(mouse ? event.clientY : rect.bottom, innerHeight - bounds.height - 5)) / scale + 'px'
  items[0].focus({ preventScroll: true })
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (!menu.contains(e.target as Node)) close()
    },
    options,
  )
  for (const type of ['resize', 'hashchange', 'blur'])
    window.addEventListener(type, () => close(), { signal: controller.signal })
  window.addEventListener(
    'scroll',
    (e) => {
      if (!menu.contains(e.target as Node)) close()
    },
    options,
  )
  window.addEventListener(
    'keydown',
    (e) => {
      e.stopImmediatePropagation()
      if (e.key === 'Escape' || e.key === 'Tab') {
        e.preventDefault()
        close(true)
        return
      }
      const i = items.indexOf(document.activeElement as HTMLButtonElement)
      const next = (
        { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: items.length - 1 } as Record<string, number>
      )[e.key]
      if (next !== undefined) {
        e.preventDefault()
        items[(next + items.length) % items.length].focus()
      }
    },
    options,
  )
}

function fieldMenu(field: HTMLTextAreaElement | HTMLInputElement): Action[] {
  const start = field.selectionStart,
    end = field.selectionEnd
  if (start === null || end === null || field.disabled) return []
  const value = field.value
  const actions: Action[] = []
  function replace(text: string) {
    if (!field.isConnected || field.value !== value || field.readOnly || field.disabled) return
    field.focus()
    field.setSelectionRange(start, end)
    document.execCommand(text ? 'insertText' : 'delete', false, text)
  }
  if (start !== end && field.type !== 'password') {
    const copy = () => navigator.clipboard.writeText(value.slice(start, end))
    actions.push(['복사', copy])
    if (!field.readOnly)
      actions.push([
        '잘라내기',
        async () => {
          await copy()
          replace('')
        },
      ])
  }
  if (!field.readOnly)
    actions.push([
      '붙여넣기',
      async () => {
        const text = await navigator.clipboard.readText()
        if (text) replace(text)
      },
    ])
  actions.push([
    '모두 선택',
    () => {
      field.focus()
      field.select()
    },
  ])
  return actions
}

export function ContextMenus() {
  const { state, go, edit, page, sheet, execute, busy } = useOrbit()
  const workspace = useWindowTabs()
  const show = useEffectEvent((event: MouseEvent) => {
    if (event.defaultPrevented || !(event.target instanceof Element)) return
    const target = event.target
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)
      return openMenu(event, fieldMenu(target))
    const items: Action[] = []
    const copy = (text: string, label: string) =>
      items.push([label, () => navigator.clipboard.writeText(text)])
    function notifications(key: string) {
      items.push(deviceAction('muted', key))
      if (!currentDevice().alerts) items.push(['기기 알림 설정…', () => go('settings', 'notifications')])
    }
    const selection = getSelection()
    if (selection?.toString() && selection.containsNode(target, true))
      copy(selection.toString(), '선택 영역 복사')
    const threadId = target.closest<HTMLElement>('[data-thread]')?.dataset.thread
    const projectId = target.closest<HTMLElement>('[data-project]')?.dataset.project
    const thread = state.threads.find((t) => t.id === threadId)
    const project = state.projects.find((p) => p.id === projectId)
    const turn = target.closest<HTMLElement>('[data-turn]')
    const run = state.runs.find((r) => r.id === turn?.dataset.turn)
    const link = target.closest<HTMLAnchorElement>('a[href]')
    const file = target.closest<HTMLElement>('[data-relative]')
    const schedule = target.closest<HTMLElement>('[data-schedule]')?.dataset.schedule
    const automation = state.automations.find((a) => a.id === schedule)
    const code = target.closest('pre')
    if (link) items.push(['링크 열기', () => link.click()])
    if (link) copy(link.href, '링크 복사')
    if (code) copy(code.innerText, '코드 복사')
    if (thread) {
      items.push(
        ['대화 열기', () => go('thread', thread.id)],
        ['대화 검색', () => edit({ kind: 'search', thread: thread.id })],
      )
      if (thread.kind === 'project' && thread.project)
        items.push(
          [
            '터미널 탭 열기',
            () => {
              requestTerminal(thread.id)
              go('thread', thread.id, 'terminal')
            },
          ],
          ['브라우저 탭 열기', () => go('thread', thread.id, 'browser')],
        )
      if (thread.kind === 'staff') {
        items.push(['봇 설정', () => edit({ kind: 'staff', staff: thread })])
        if (!thread.archived && !busy)
          items.push([
            thread.paused ? '봇 재개' : '봇 일시 정지',
            () => execute({ type: 'thread.pause', id: thread.id, paused: !thread.paused }),
          ])
      } else if (thread.kind === 'room')
        items.push(['단체방 설정', () => edit({ kind: 'room', room: thread })])
      else items.push(['이름 변경', () => edit({ kind: 'rename', thread })])
      copy(thread.id, '대화 ID 복사')
      notifications('thread:' + thread.id)
      if (workspace && sessionTabs(workspace.tabs, thread.id).length)
        items.push(['대화 탭 닫기', () => workspace.closeSession(thread.id)])
    } else if (project) {
      items.push(
        ['프로젝트 홈', () => go('project', project.id)],
        ['새 대화', () => edit({ kind: 'session', project: project.id })],
        ['정보와 지침 편집', () => edit({ kind: 'project', project })],
      )
      copy(project.folder, '폴더 경로 복사')
      const key = 'project:' + project.id
      notifications(key)
      items.push(deviceAction('hidden', key))
    } else if (run) {
      if (run.result && target.closest('.message,.run-item')) copy(run.result, '답변 복사')
      copy(run.prompt, '요청 복사')
      items.push(['실행 내역', () => edit({ kind: 'run', id: run.id })])
      if (!target.closest('.chat')) items.push(['담당 대화 열기', () => go('thread', run.thread)])
    } else if (automation) {
      items.push(
        ['자동화 수정', () => edit({ kind: 'automation', automation })],
        ['담당 봇 열기', () => go('thread', automation.thread)],
        ['실행 기록', () => go('history', 'automation')],
      )
    } else if (file) {
      if (file.matches('button')) items.push(['폴더 열기', () => file.click()])
      copy(file.dataset.relative!, '상대 경로 복사')
    }
    if (!items.length && target.closest('.navigation-shell')) {
      items.push(
        ['새 대화', () => edit({ kind: 'session' })],
        ['봇 추가', () => edit({ kind: 'staff' })],
        ['프로젝트 추가', () => edit({ kind: 'project' })],
      )
    }
    if (
      target.closest('.navigation-shell') &&
      !thread &&
      state.projects.some((p) => currentDevice().hidden['project:' + p.id])
    )
      items.push(['프로젝트 표시 설정…', () => go('settings', 'appearance')])
    if (!items.length) {
      const text = target.closest<HTMLElement>('p,li,td,h1,h2,h3,.copy')?.innerText
      if (text) copy(text, '텍스트 복사')
      if (!sheet && !target.closest('dialog') && page !== 'setup')
        items.push(['빠른 이동', () => edit({ kind: 'switch' })], ['설정', () => go('settings')])
    }
    openMenu(event, items)
  })
  useEffect(() => {
    document.addEventListener('contextmenu', show)
    return () => {
      dismiss?.()
      document.removeEventListener('contextmenu', show)
    }
  }, [])
  return null
}
