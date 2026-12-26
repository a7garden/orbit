// Files and images are structured-cloned locally, never uploaded for recovery.
// Own writes by window so sending in one tab cannot erase another tab's work.
const ttl = 7 * 86400000
const storeName = 'composer'
let db: IDBDatabase | undefined
let owner = ''
const keys = new Map<string, string>()
const revisions = new Map<string, string>()
const ids = new Set<string>()
export function recoveredThreads() {
  return new Set(ids)
}
const queuePrefix = 'queued:'
export async function restoreDrafts<T>(destination: Map<string, T>, queued?: Map<string, string>) {
  if (location.hostname !== '127.0.0.1' && location.hostname !== 'localhost') return
  try {
    owner = sessionStorage.getItem('orbit-writer') || crypto.randomUUID()
    sessionStorage.setItem('orbit-writer', owner)
    db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('orbit-unsent', 1)
      req.onupgradeneeded = () => req.result.createObjectStore(storeName)
      req.onblocked = req.onerror = () => reject()
      req.onsuccess = () => resolve(req.result)
    })
    const tx = db.transaction(storeName, 'readwrite')
    const store = tx.objectStore(storeName)
    const current = new Map<string, number>()
    const cursor = store.openCursor()
    cursor.onsuccess = () => {
      const item = cursor.result
      if (!item) return
      const { id, time, value, writer } = item.value
      if (time < Date.now() - ttl) item.delete()
      else if (writer === owner || time > (current.get(id) ?? 0)) {
        current.set(id, writer === owner ? Infinity : time)
        if (id.startsWith(queuePrefix)) queued?.set(id.slice(queuePrefix.length), value.text)
        else destination.set(id, value)
        keys.set(id, String(item.key))
        revisions.set(id, value.request)
        if (!id.startsWith(queuePrefix)) ids.add(id)
      }
      item.continue()
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject()
    })
  } catch {
    db = undefined
  }
}
export function persistQueuedDraft(revision: string, text?: string) {
  persistDraft(queuePrefix + revision, text === undefined ? undefined : { request: revision, text })
}
// Don't reopen a window until the last write for each draft has actually committed.
const writes = new Map<string, Promise<boolean>>()
export async function flushDrafts() {
  const pending = [...writes.values()]
  if (!pending.length) return true
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      Promise.all(pending).then((results) => results.every(Boolean) && writes.size === 0),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), 3000)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}
export function persistDraft(id: string, value?: { request: string; text?: string }) {
  if (!db) {
    if (value) writes.set(id, Promise.resolve(false))
    else writes.delete(id)
    return
  }
  let done!: (ok: boolean) => void
  const pending = new Promise<boolean>((resolve) => {
    done = resolve
  })
  writes.set(id, pending)
  const warn = () => {
    done(false)
    if (writes.get(id) !== pending) return
    window.dispatchEvent(
      new CustomEvent('orbit-warning', {
        detail: '이 기기에 초안을 저장하지 못했습니다. 창을 닫기 전에 내용을 복사하세요.',
      }),
    )
  }
  let tx: IDBTransaction | undefined
  try {
    tx = db.transaction(storeName, 'readwrite')
    tx.oncomplete = () => {
      if (writes.get(id) === pending) writes.delete(id)
      done(true)
    }
    tx.onabort = warn
    const store = tx.objectStore(storeName)
    const previous = keys.get(id)
    const revision = revisions.get(id)
    const key = owner + ':' + id
    if (previous && previous !== key) {
      const read = store.get(previous)
      read.onsuccess = () => {
        if (read.result?.value?.request === revision) store.delete(previous)
      }
    }
    if (value) {
      store.put({ id, value, time: Date.now(), writer: owner }, key)
      keys.set(id, key)
      revisions.set(id, value.request)
    } else {
      store.delete(key)
      keys.delete(id)
      revisions.delete(id)
      ids.delete(id)
    }
  } catch {
    if (tx) {
      tx.onabort = null
      try {
        tx.abort()
      } catch {
        /* already inactive */
      }
    }
    warn()
  }
}
