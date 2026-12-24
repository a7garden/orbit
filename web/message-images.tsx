import { useEffect, useRef, useState } from 'react'
import { Annotate } from './annotation.tsx'
import { X } from 'lucide-react'
import type { Run } from '../shared/model.ts'
import { Dialog, Icon } from './ui.tsx'

export function PhotoTile({
  slot,
  source,
  remove,
  annotate,
}: {
  slot: number
  source: File | string
  remove?: () => void
  annotate?: (file: File) => void
}) {
  const tile = useRef<HTMLButtonElement>(null)
  const [url, set] = useState('')
  const [error, failed] = useState(false)
  const [open, show] = useState(false)
  useEffect(() => {
    let object = ''
    const controller = new AbortController()
    const { signal } = controller
    function display(blob: Blob) {
      if (signal.aborted) return
      object = URL.createObjectURL(blob)
      set(object)
    }
    set('')
    failed(false)
    if (source instanceof File) display(source)
    else {
      const observer = new IntersectionObserver(
        ([entry]) => {
          if (!entry.isIntersecting) return
          observer.disconnect()
          void fetch(source, { headers: { 'X-Orbit-Client': '1' }, signal })
            .then((r) => {
              if (!r.ok) throw Error()
              return r.blob()
            })
            .then(display)
            .catch(() => {
              if (!signal.aborted) failed(true)
            })
        },
        { rootMargin: '200px' },
      )
      observer.observe(tile.current!)
      signal.addEventListener('abort', () => observer.disconnect())
    }
    return () => {
      controller.abort()
      if (object) URL.revokeObjectURL(object)
    }
  }, [source])
  const label = '이미지 #' + slot
  return (
    <div className="photo-tile">
      <button
        ref={tile}
        className="plain photo-thumb"
        type="button"
        disabled={!url || error}
        aria-label={label + (error ? ' 불러오기 실패' : ' 크게 보기')}
        onClick={() => show(true)}
      >
        {url && !error && <img src={url} alt="" onError={() => failed(true)} />}
        {error && <span>오류</span>}
        <b>#{slot}</b>
      </button>
      {remove && (
        <Icon className="icon photo-remove" label={label + ' 삭제'} onClick={remove}>
          <X />
        </Icon>
      )}
      {open && url && (
        <Dialog title={label} close={() => show(false)}>
          {annotate ? (
            <Annotate
              url={url}
              label={label}
              apply={(file) => {
                annotate(file)
                show(false)
              }}
            />
          ) : (
            <img className="photo-large" src={url} alt={label} />
          )}
        </Dialog>
      )}
    </div>
  )
}

export function RunImages({ run }: { run: Run }) {
  if (!run.imageSlots?.length) return null
  const id = run.round_id ?? run.id
  return (
    <div className="photo-strip">
      {run.imageSlots.map((slot) => (
        <PhotoTile key={id + ':' + slot} slot={slot} source={'/api/message-images/' + id + '/' + slot} />
      ))}
    </div>
  )
}
