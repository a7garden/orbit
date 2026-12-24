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
