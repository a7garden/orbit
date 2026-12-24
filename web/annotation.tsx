import { useRef, useState, type PointerEvent } from 'react'
import { Undo2 } from 'lucide-react'
import { imageSide } from '../shared/message-images.ts'
import { Icon } from './ui.tsx'

type Mark = { x: number; y: number; endX: number; endY: number }

function paint(canvas: HTMLCanvasElement, image: HTMLImageElement, marks: Mark[]) {
  const context = canvas.getContext('2d')
  if (!context) return
  // Repaint from the original even when the attachment has transparent pixels.
  context.clearRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  const width = Math.max(2, Math.min(canvas.width, canvas.height) / 180)
  for (const mark of marks) {
    const { x, y, endX, endY } = mark
    context.beginPath()
    if (Math.abs(endX - x) < width * 2 || Math.abs(endY - y) < width * 2)
      context.arc(x, y, width * 4, 0, 2 * Math.PI)
    else context.rect(x, y, endX - x, endY - y)
    context.lineWidth = width + 2
    context.strokeStyle = '#fff'
    context.stroke()
    context.lineWidth = width
    context.strokeStyle = '#d32a24'
    context.stroke()
  }
}

export function Annotate({ url, label, apply }: { url: string; label: string; apply: (file: File) => void }) {
  const source = useRef<HTMLImageElement>(null)
  const ref = useRef<HTMLCanvasElement>(null)
  const drag = useRef<Mark | null>(null)
  const [marks, set] = useState<Mark[]>([])
  const [saving, save] = useState(false)
  const [error, warn] = useState(false)
  const [ready, loaded] = useState(false)
  function coords(e: PointerEvent<HTMLCanvasElement>) {
    const canvas = e.currentTarget
    const rect = canvas.getBoundingClientRect()
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) * canvas.width,
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)) * canvas.height,
    }
  }
  function change(next: Mark[]) {
    set(next)
    paint(ref.current!, source.current!, next)
  }
  function finish() {
    if (saving || !marks.length) return
    save(true)
    const canvas = ref.current!
    paint(canvas, source.current!, marks)
    canvas.toBlob((blob) => {
      if (ref.current !== canvas) return
      save(false)
      if (!blob || blob.size > 20 * 1024 * 1024) {
        warn(true)
        return
      }
      apply(new File([blob], 'annotation.png', { type: 'image/png' }))
    }, 'image/png')
  }
  return (
    <div className="photo-markup">
      <img
        ref={source}
        src={url}
        hidden
        alt=""
        onError={() => warn(true)}
        onLoad={(e) => {
          const image = e.currentTarget
          const canvas = ref.current!
          const scale = Math.min(1, imageSide / Math.max(image.naturalWidth, image.naturalHeight))
          canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
          canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
          paint(canvas, image, [])
          loaded(true)
        }}
      />
      <canvas
        className="photo-large"
        ref={ref}
        aria-label={label}
        onPointerDown={(e) => {
          if (!ready || saving || drag.current || e.button !== 0 || !e.isPrimary) return
          const { x, y } = coords(e)
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { x, y, endX: x, endY: y }
        }}
        onPointerMove={(e) => {
          if (!drag.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return
          const { x, y } = coords(e)
          drag.current.endX = x
          drag.current.endY = y
          paint(e.currentTarget, source.current!, [...marks, drag.current])
        }}
        onPointerUp={(e) => {
          if (!drag.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return
          const { x, y } = coords(e)
          change([...marks, { ...drag.current, endX: x, endY: y }])
          drag.current = null
        }}
        onLostPointerCapture={() => {
          if (drag.current) change(marks)
          drag.current = null
        }}
      />
      <div className="actions">
        <span role="status">
          {error ? '표시를 저장하지 못했습니다.' : '클릭하면 원, 드래그하면 사각형을 그립니다.'}
        </span>
        <Icon
          label="마지막 표시 지우기"
          disabled={saving || !marks.length}
          onClick={() => change(marks.slice(0, -1))}
        >
          <Undo2 />
        </Icon>
        <button className="primary" disabled={!marks.length || saving} onClick={finish}>
          첨부에 적용
        </button>
      </div>
    </div>
  )
}
