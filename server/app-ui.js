// Loaded only inside /widget-frame. This factory has no access to the message port.
function createOrbitUI(css) {
  let theme = 'light dark',
    reduce = false,
    style
  function sync() {
    if (!style?.isConnected) return
    document.documentElement.toggleAttribute('data-orbit-reduce', reduce)
    style.textContent = css + '\n.orbit-ui { color-scheme: ' + theme + '; }'
  }
  function element(tag, name, label, tone) {
    if (!style?.isConnected) {
      style = document.createElement('style')
      document.head.append(style)
      sync()
    }
    const node = document.createElement(tag)
    node.className = 'orbit-ui orbit-' + name
    node.textContent = String(label)
    if (tone) node.dataset.tone = tone
    return node
  }
  function status(label, tone = 'neutral', busy = false) {
    const node = element('span', 'status', label, tone)
    node.toggleAttribute('data-busy', busy)
    node.setAttribute('role', 'status')
    return node
  }
  function notice(label, tone = 'info') {
    const node = element('div', 'notice', label, tone)
    node.setAttribute('role', 'status')
    node.classList.add('orbit-enter')
    return node
  }
  function progress(label, value, total) {
    if (![value, total].every(Number.isFinite) || value < 0 || value > total)
      throw new RangeError('Expected 0 <= value <= total')
    const node = element('div', 'meter', label, total && value === total ? 'success' : 'info')
    const count = document.createElement('span')
    count.textContent = value + ' / ' + total
    const bar = document.createElement('progress')
    bar.max = total || 1
    bar.value = value
    bar.setAttribute('aria-label', label)
    bar.setAttribute('aria-valuetext', count.textContent)
    node.append(count, bar)
    return node
  }
  function disclosure(label, content, open = false) {
    const node = element('details', 'disclosure', '')
    const header = document.createElement('summary')
    header.textContent = label
    const body = document.createElement('div')
    body.append(content)
    node.append(header, body)
    node.open = open
    return node
  }
  function button(label, onClick) {
    const node = element('button', 'action', label)
    node.type = 'button'
    node.addEventListener('click', onClick)
    return node
  }
  return {
    ui: Object.freeze({ status, progress, notice, disclosure, button }),
    preferences(settings) {
      theme = settings.dark ? 'dark' : 'light'
      reduce = !!settings.reduce
      sync()
    },
  }
}
