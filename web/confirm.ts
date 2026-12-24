// One modal at a time. Backdrop, Escape and navigation always cancel.
export function askConfirm(message: string, accept = '확인'): Promise<boolean> {
  if (document.querySelector('dialog.orbit-confirm')) return Promise.resolve(false)
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog')
    dialog.className = 'orbit-confirm'
    dialog.setAttribute('aria-labelledby', 'confirm-question')
    const question = document.createElement('p')
    question.id = 'confirm-question'
    question.textContent = message
    const actions = document.createElement('footer')
    const cancel = document.createElement('button')
    cancel.type = 'button'
    cancel.autofocus = true
    cancel.textContent = '취소'
    const ok = document.createElement('button')
    ok.type = 'button'
    ok.className = 'primary'
    ok.textContent = accept
    actions.append(cancel, ok)
    dialog.append(question, actions)
    document.body.append(dialog)
    const abort = () => dialog.close()
    cancel.onclick = abort
    ok.onclick = () => dialog.close('accept')
    dialog.onclose = () => {
      window.removeEventListener('hashchange', abort)
      dialog.remove()
      resolve(dialog.returnValue === 'accept')
    }
    dialog.onclick = (e) => {
      if (e.target === dialog) abort()
    }
    window.addEventListener('hashchange', abort)
    dialog.showModal()
  })
}
