export function measureEdges(view: HTMLElement) {
  const remaining = view.scrollHeight - view.clientHeight - view.scrollTop
  const top = view.scrollTop > 1
  const edges = remaining > 1 ? (top ? 'both' : 'bottom') : top ? 'top' : 'none'
  if (view.dataset.edges !== edges) view.dataset.edges = edges
  return remaining
}

// React ref cleanup owns the observers, including when a hidden panel is reopened.
export function watchEdges(view: HTMLElement | null) {
  if (!view) return
  const measure = () => measureEdges(view)
  const resize = new ResizeObserver(measure)
  const observe = () => {
    resize.disconnect()
    resize.observe(view)
    for (const child of view.children) resize.observe(child)
    measure()
  }
  const children = new MutationObserver(observe)
  children.observe(view, { childList: true })
  view.addEventListener('scroll', measure)
  observe()
  return () => {
    view.removeEventListener('scroll', measure)
    children.disconnect()
    resize.disconnect()
  }
}

// Show just the scrolling element's thumb, including nested and keyboard-scrolled panels.
const timers = new WeakMap<Element, number>()
document.addEventListener(
  'scroll',
  (event) => {
    const element = event.target === document ? document.scrollingElement : event.target
    if (!(element instanceof Element) || !matchMedia('(pointer: fine) and (forced-colors: none)').matches)
      return
    if (!timers.has(element)) element.setAttribute('data-scrolling', '')
    clearTimeout(timers.get(element))
    timers.set(
      element,
      window.setTimeout(() => {
        element.removeAttribute('data-scrolling')
        timers.delete(element)
      }, 850),
    )
  },
  { capture: true, passive: true },
)
