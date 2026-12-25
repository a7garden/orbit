export type Hint = { anchor: HTMLElement; label: string; thread?: string }
type Point = { x: number; y: number }
export function moved(from: Point, to: Point) {
  return (from.x - to.x) ** 2 + (from.y - to.y) ** 2 > 5 ** 2
}
export function hintDelay(keyboard: boolean, preview: boolean) {
  return keyboard ? 480 : preview ? 850 : 720
}

// A pointer crossing the rail is not a request for a preview. In particular,
// focus after a click must never take the shorter keyboard path.
export function watchHints(set: (hint?: Hint) => void) {
  const controller = new AbortController()
  const opts = { capture: true, signal: controller.signal }
  let pending: Hint | undefined
  let origin: Point | undefined
  let timer: number | undefined
  let displayed = false
  let observer: MutationObserver | undefined
  let keyboard = false
  let muted: HTMLElement | undefined
  let native: { anchor: HTMLElement; title: string } | undefined
  const owner = (node: EventTarget | null) => {
    if (!(node instanceof Element)) return
    const anchor = node.closest<HTMLElement>('[data-tip],[title],[data-thread],[data-orbit-hover]')
    if (!anchor || anchor.closest('[inert],[hidden]')) return
    const control = node.closest('button,a,input,textarea,select')
    if (control && control !== anchor && anchor.contains(control)) return
    return anchor
  }
  function hide() {
    clearTimeout(timer)
    pending = undefined
    origin = undefined
    observer?.disconnect()
    if (displayed) set()
    displayed = false
  }
  function restore() {
    if (!native) return
    const { anchor, title } = native
    delete anchor.dataset.orbitHover
    if (!anchor.hasAttribute('title')) anchor.title = title
    native = undefined
  }
  function suppressNative(anchor?: HTMLElement) {
    if (native && native.anchor !== anchor) restore()
    if (anchor?.title) {
      native = { anchor, title: anchor.title }
      anchor.dataset.orbitHover = ''
      anchor.removeAttribute('title')
    }
  }
  function request(anchor: HTMLElement, point?: Point) {
    if (muted === anchor) return
    if (pending?.anchor === anchor && (displayed || (point && origin && !moved(origin, point)))) return
    hide()
    suppressNative(anchor)
    const label = anchor.dataset.tip || native?.title || ''
    const thread =
      anchor.dataset.thread ??
      (anchor.matches('.ws-tab:not([data-tool]) > .plain') ? anchor.parentElement?.dataset.thread : undefined)
    if (!label && !thread) return
    pending = { anchor, label, thread }
    origin = point
    timer = window.setTimeout(
      () => {
        const target = point ? document.elementFromPoint(point.x, point.y) : document.activeElement
        if (
          !anchor.isConnected ||
          owner(target) !== anchor ||
          document.hidden ||
          document.querySelector('.orbit-context')
        ) {
          hide()
          return
        }
        displayed = true
        set(pending)
        // Detached buttons (e.g. a removed queue item) receive no pointerout.
        observer = new MutationObserver(() => {
          if (!anchor.isConnected || anchor.closest('[hidden],[inert]')) release()
        })
        observer.observe(document.body, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['hidden', 'inert'],
        })
      },
      hintDelay(!point, !!thread),
    )
  }
  function release() {
    hide()
    muted = undefined
    restore()
  }
  function cancel() {
    if (pending) muted = pending.anchor
    hide()
  }
  document.addEventListener(
    'pointerover',
    (e) => {
      if (e.pointerType === 'mouse') suppressNative(owner(e.target))
    },
    opts,
  )
  document.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType !== 'mouse') return
      if (e.buttons || e.ctrlKey || e.metaKey) {
        cancel()
        return
      }
      const anchor = owner(e.target)
      if (!anchor) {
        if (pending) release()
        return
      }
      keyboard = false
      if (muted !== anchor) muted = undefined
      request(anchor, { x: e.clientX, y: e.clientY })
    },
    opts,
  )
  document.addEventListener(
    'pointerout',
    (e) => {
      if (e.pointerType !== 'mouse') return
      const next = owner(e.relatedTarget)
      if (native && native.anchor !== next) restore()
      if (muted !== next) muted = undefined
      if (origin && pending?.anchor !== next) hide()
    },
    opts,
  )
  document.addEventListener(
    'pointerdown',
    (e) => {
      keyboard = false
      hide()
      muted = owner(e.target)
    },
    opts,
  )
  document.addEventListener(
    'keydown',
    (e) => {
      keyboard = ['Tab', 'ArrowUp', 'ArrowDown', 'ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)
      cancel()
      if (keyboard) muted = undefined
    },
    opts,
  )
  document.addEventListener(
    'focusin',
    (e) => {
      if (!keyboard) return
      keyboard = false
      const anchor = owner(e.target)
      if (anchor?.matches(':focus-visible')) request(anchor)
    },
    opts,
  )
  document.addEventListener(
    'focusout',
    () => {
      if (!origin) {
        hide()
        restore()
      }
    },
    opts,
  )
  for (const type of ['scroll', 'resize', 'contextmenu', 'dragstart', 'pointercancel'])
    window.addEventListener(type, cancel, opts)
  window.addEventListener('blur', release, { signal: controller.signal })
  document.addEventListener('visibilitychange', release, opts)
  return () => {
    controller.abort()
    release()
  }
}
