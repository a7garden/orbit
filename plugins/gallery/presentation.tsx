import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Check, ImageOff, LoaderCircle, Maximize2, Minus, Plus, RotateCcw } from 'lucide-react'
import {
  Scenes,
  VisualContext,
  VisualDialog,
  VisualFrame,
  type Spec,
  type VisualViews,
} from '../../web/visual-host.tsx'
type GallerySpec = Spec<'gallery'>
type Panel = GallerySpec['scenes'][number]['panels'][number]
type Picture = Extract<Panel, { kind: 'image' }>
type Mock = Extract<Panel, { kind: 'mockup' }>

function Mockup({ panel: p }: { panel: Mock }) {
  return (
    <div className="mock-screen" data-layout={p.layout} data-color={p.accent}>
      {p.layout !== 'card' && (
        <div className="mock-chrome" aria-hidden>
          <i />
          <i />
          <i />
        </div>
      )}
      <div className="mock-content">
        {p.eyebrow && <span className="mock-kicker">{p.eyebrow}</span>}
        <strong>{p.heading}</strong>
        {p.detail && <span className="mock-detail">{p.detail}</span>}
        {p.rows.length > 0 && (
          <div className="mock-rows">
            {p.rows.map((r, i) => (
              <div key={i}>
                {r.checked !== undefined && <i data-checked={r.checked}>{r.checked && <Check />}</i>}
                <span>{r.label}</span>
                {r.value && <b>{r.value}</b>}
              </div>
            ))}
          </div>
        )}
        {p.action && <span className="mock-action">{p.action}</span>}
      </div>
    </div>
  )
}
function Viewer({ src, panel, close }: { src: string; panel: Picture; close: () => void }) {
  const [zoom, resize] = useState(1)
  const box = useRef<HTMLDivElement>(null)
  const center = useRef({ x: 0.5, y: 0.5 })
  function change(next: number) {
    const el = box.current!
    center.current = {
      x: (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth,
      y: (el.scrollTop + el.clientHeight / 2) / el.scrollHeight,
    }
    resize(next)
  }
  useLayoutEffect(() => {
    const el = box.current!
    el.scrollTo(
      center.current.x * el.scrollWidth - el.clientWidth / 2,
      center.current.y * el.scrollHeight - el.clientHeight / 2,
    )
  }, [zoom])
  return (
    <VisualDialog title={panel.caption} close={close}>
      <div className="visual-zoom" ref={box} tabIndex={0} onDoubleClick={() => change(zoom === 1 ? 2 : 1)}>
        <img src={src} alt={panel.alt} style={{ width: zoom * 100 + '%', height: zoom * 100 + '%' }} />
      </div>
      <div className="visual-scale">
        <button
          type="button"
          className="visual-icon"
          disabled={zoom <= 1}
          aria-label="축소"
          onClick={() => change(zoom - 0.5)}
        >
          <Minus />
        </button>
        <span aria-live="polite">{zoom * 100}%</span>
        <button
          type="button"
          className="visual-icon"
          disabled={zoom >= 4}
          aria-label="확대"
          onClick={() => change(zoom + 0.5)}
        >
          <Plus />
        </button>
        <button
          type="button"
          className="visual-icon"
          disabled={zoom === 1}
          aria-label="화면에 맞추기"
          onClick={() => change(1)}
        >
          <RotateCcw />
        </button>
      </div>
    </VisualDialog>
  )
}
function ImagePanel({ panel: p }: { panel: Picture }) {
  const { image } = useContext(VisualContext)
  const [retry, again] = useState(0)
  const [src, set] = useState<string>()
  const [open, show] = useState(false)
  const load = useRef(image)
  load.current = image
  const key = 'file' in p ? p.file : p.attachment
  useEffect(() => {
    let current = true
    set(undefined)
    const read = load.current
    if (!read) {
      set('')
      return
    }
    void read(typeof key === 'string' ? { file: key } : { attachment: key }).then(
      (data) => {
        if (current) set(data)
      },
      () => {
        if (current) set('')
      },
    )
    return () => {
      current = false
    }
  }, [key, retry])
  if (src == null)
    return (
      <div className="visual-empty" role="status">
        <LoaderCircle />
        불러오는 중…
      </div>
    )
  if (!src)
    return (
      <div className="visual-empty">
        <ImageOff />
        {p.alt}
        <span>이미지를 불러올 수 없습니다.</span>
        {image && (
          <button type="button" className="visual-subtle" onClick={() => again((n) => n + 1)}>
            재시도
          </button>
        )}
      </div>
    )
  return (
    <>
      <button
        type="button"
        className="visual-picture"
        onClick={() => show(true)}
        aria-label={p.caption + ' · ' + '이미지 확대'}
      >
        <img src={src} alt={p.alt} onError={() => set('')} />
        <Maximize2 />
      </button>
      {open && <Viewer src={src} panel={p} close={() => show(false)} />}
    </>
  )
}
function Gallery({ spec: s }: { spec: GallerySpec }) {
  const [index, select] = useState(0)
  const current = s.scenes[index]
  return (
    <VisualFrame title={s.title} selection={current.label}>
      <Scenes labels={s.scenes.map((o) => o.label)} index={index} select={select}>
        <div className="visual-panels" data-count={current.panels.length}>
          {current.panels.map((p, i) => (
            <figure key={i} className="visual-panel" data-kind={p.kind}>
              {p.kind === 'image' ? <ImagePanel panel={p} /> : <Mockup panel={p} />}
              <figcaption>
                {p.caption}
                {p.kind === 'mockup' && <span>목업</span>}
              </figcaption>
            </figure>
          ))}
        </div>
        {current.summary && <div className="visual-summary">{current.summary}</div>}
      </Scenes>
    </VisualFrame>
  )
}
export default { visual: { gallery: Gallery } satisfies VisualViews }
