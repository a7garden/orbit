import { useState, useRef } from 'react'
import {
  Box,
  Braces,
  Globe,
  Folder,
  Gamepad2,
  Music2,
  PenTool,
  Layers3,
  Rocket,
  Notebook,
  Terminal,
  Image,
  FlaskConical,
  Cloud,
  AppWindow,
  Database,
  Shapes,
  GitBranch,
  Check,
  ChevronDown,
  Upload,
} from 'lucide-react'
import type { Project } from '../shared/model.ts'

// Numeric indices are persisted. Append new designs instead of reordering them.
const colors = [
  ['흑연', '#303136'],
  ['코발트', '#3865cb'],
  ['보라', '#7952ba'],
  ['청록', '#128478'],
  ['산호', '#d15845'],
  ['호박', '#bb7216'],
  ['장미', '#be4775'],
  ['하늘', '#147ca7'],
  ['풀잎', '#558435'],
  ['은색', '#78808b'],
]
const folders = [
  Folder,
  Box,
  Braces,
  Gamepad2,
  Globe,
  PenTool,
  Terminal,
  Layers3,
  Rocket,
  Music2,
  Notebook,
  Image,
  FlaskConical,
  Cloud,
  AppWindow,
  Database,
  Shapes,
  GitBranch,
]
const labels = [
  '폴더',
  '상자',
  '코드',
  '게임',
  '웹',
  '디자인',
  '터미널',
  '레이어',
  '로켓',
  '음악',
  '노트',
  '그림',
  '실험',
  '클라우드',
  '앱',
  '데이터',
  '도형',
  '브랜치',
]
const bots = [
  '도트',
  '로버',
  '고양이',
  '오빗',
  '픽셀',
  '새싹',
  '유령',
  '노바',
  '안테나',
  '별',
  '토끼',
  '해파리',
  '터미널',
  '구름',
  '고글',
  '반달',
  '리본',
  '우주선',
]
const crew = ['루미', '모카', '모찌', '포포', '코스모', '피코', '보라', '루루', '비비']
function mascot(n: number) {
  const eyes = (
    <g fill="var(--tone)">
      <rect x="11" y="15" width="3" height="5" rx="1.5" />
      <rect x="18" y="15" width="3" height="5" rx="1.5" />
    </g>
  )
  switch (n) {
    case 0:
      return (
        <>
          <rect x="5" y="8" width="22" height="17" rx="8" />
          <rect x="8" y="11" width="16" height="11" rx="5.5" fill="var(--tone)" />
          <path d="M13 15v3m6-3v3" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        </>
      )
    case 1:
      return (
        <>
          <path d="M6 12Q6 9 10 9H22Q26 9 26 12V21Q26 24 22 24H10Q6 24 6 21ZM2 14H5V20H2ZM27 14H30V20H27Z" />
          <circle cx="16" cy="6" r="2.5" />
          {eyes}
        </>
      )
    case 2:
      return (
        <>
          <path d="M6 6L13 11Q16 10 19 11L26 6L27 18Q27 26 16 26Q5 26 5 18Z" />
          {eyes}
          <path d="M14 21h4l-2 2z" fill="var(--tone)" />
        </>
      )
    case 3:
      return (
        <g transform="rotate(-37 16 16)">
          <ellipse cx="16" cy="16" rx="13" ry="6.2" fill="none" stroke="currentColor" strokeWidth="2.6" />
          <circle cx="16" cy="16" r="3.3" />
        </g>
      )
    case 4:
      return (
        <>
          <path d="M8 6h3v4h10V6h3v4h-2v3h4v3h3v7h-3v-3h-3v5h-4v-3h-6v3H9v-5H6v3H3v-7h3v-3h4v-3H8z" />
          <path fill="var(--tone)" d="M10 15h4v3h-4zm8 0h4v3h-4z" />
        </>
      )
    case 5:
      return (
        <>
          <path d="M16 13Q4 13 5 3Q14 3 16 10Q19 3 26 4Q26 12 16 13" />
          <rect x="6" y="12" width="20" height="15" rx="7" />
          {eyes}
        </>
      )
    case 6:
      return (
        <>
          <path d="M6 26V16a10 10 0 0 1 20 0v10l-5-3-5 3-5-3z" />
          {eyes}
        </>
      )
    case 7:
      return (
        <path d="M16 2Q18 14 30 16Q18 18 16 30Q14 18 2 16Q14 14 16 2M24 3l1.4 3L29 7.5 25.4 9 24 12l-1.4-3L19 7.5 22.6 6Z" />
      )
    case 8:
      return (
        <>
          <path d="M10 13L7 6m15 7 3-7" stroke="currentColor" strokeWidth="2" />
          <circle cx="7" cy="6" r="2" />
          <circle cx="25" cy="6" r="2" />
          <rect x="5" y="11" width="22" height="15" rx="5" />
          {eyes}
        </>
      )
    case 9:
      return (
        <>
          {Array.from({ length: 8 }, (_, i) => (
            <rect
              key={i}
              x="14"
              y="3"
              width="4"
              height="26"
              rx="2"
              transform={'rotate(' + i * 22.5 + ' 16 16)'}
            />
          ))}
          <circle cx="16" cy="16" r="5" fill="var(--tone)" />
          <circle cx="16" cy="16" r="2" />
        </>
      )
    case 10:
      return (
        <>
          <ellipse cx="11" cy="10" rx="3" ry="8" />
          <ellipse cx="21" cy="10" rx="3" ry="8" />
          <rect x="6" y="12" width="20" height="15" rx="7" />
          {eyes}
        </>
      )
    case 11:
      return (
        <>
          <path d="M5 20V16a11 11 0 0 1 22 0v4zM8 22h3v4H8zm6 0h4v6h-4zm7 0h3v4h-3z" />
          <circle cx="16" cy="14" r="4" fill="var(--tone)" />
          <circle cx="16" cy="14" r="2" />
        </>
      )
    case 12:
      return (
        <path
          d="m7 9 7 7-7 7m10-1h8"
          fill="none"
          stroke="currentColor"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )
    case 13:
      return (
        <>
          <circle cx="16" cy="14" r="9" />
          <rect x="3" y="12" width="26" height="13" rx="6.5" />
          {eyes}
        </>
      )
    case 14:
      return (
        <>
          <rect x="3" y="9" width="26" height="15" rx="7" />
          <path
            d="M7 17h5l2-4 4 8 2-4h5"
            fill="none"
            stroke="var(--tone)"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
        </>
      )
    case 15:
      return <path d="M23 6a11.5 11.5 0 1 0 3 18A13 13 0 0 1 23 6M20 9l2 4 4 1-4 1-2 4-1-4-4-1 4-1z" />
    case 16:
      return (
        <path d="M5 10C5 5 10 5 13 9L26 21C30 25 24 29 20 25L6 12Q5 11 5 10M5 21Q4 25 9 26L14 21l-5-5zM18 10l5-5q7 0 4 6l-4 4z" />
      )
    default:
      return (
        <>
          <path d="M8 15a8 8 0 0 1 16 0z" />
          <ellipse cx="16" cy="18" rx="13" ry="4" />
          <path d="M12 23h8l3 4H9z" opacity=".7" />
        </>
      )
  }
}
function initials(name: string) {
  const words = name
    .trim()
    .split(/[\s._-]+/u)
    .filter(Boolean)
  const chars =
    words.length > 1 ? words.slice(0, 2).map((w) => Array.from(w)[0]) : Array.from(words[0] ?? '').slice(0, 2)
  return chars.join('').toUpperCase() || '·'
}
function fallback(seed: string, project: boolean) {
  const hash = Array.from(seed).reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 0)
  return (project ? 0 : hash % 18) + ':' + (hash % 10)
}
function parts(icon: string) {
  return icon.split(':').map(Number)
}
export function Mark({
  value,
  seed,
  project = false,
}: {
  value?: string | null
  seed: string
  project?: boolean
}) {
  const icon = value || fallback(seed, project)
  const image = /^crew:[0-8]$/.test(icon)
    ? '/crew/' + icon.slice(5) + '.webp'
    : icon.startsWith('pic:')
      ? '/icons/' + icon.slice(4)
      : icon.startsWith('data:')
        ? icon
        : null
  const [n, tone] = parts(image ? '0:0' : icon)
  const Glyph = folders[n] || Folder
  return (
    <span aria-hidden className={'mark ' + (project ? 'project-mark' : 'bot-mark') + ' tone-' + tone}>
      {image ? (
        <img src={image} alt="" />
      ) : project && !value ? (
        <b className="mark-letters">{initials(seed)}</b>
      ) : project ? (
        <Glyph />
      ) : (
        <svg viewBox="0 0 32 32" strokeWidth="0" fill="currentColor">
          {mascot(n)}
        </svg>
      )}
    </span>
  )
}
export function ProjectMark({ project }: { project: Pick<Project, 'icon' | 'id'> }) {
  return <Mark project value={project.icon} seed={project.id} />
}

export function readIcon(data: FormData, project: boolean) {
  const value = data.get(project ? 'projectIcon' : 'botIcon')
  if (value === 'reset') return null
  return value ? String(value) : undefined
}
export function MarkPicker({
  project = false,
  original,
  seed = 'orbit',
  preset,
}: {
  project?: boolean
  original?: string | null
  seed?: string
  preset?: string
}) {
  const [selected, set] = useState<string | null | undefined>()
  const [open, toggle] = useState(false)
  const [pending, wait] = useState(false)
  const [error, warn] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const title = project ? '프로젝트 아이콘' : '봇 아바타'
  const value = selected === undefined ? original || preset : selected
  const glyph = (!value && !project) || (!!value && /^\d+:\d$/.test(value))
  const [n, tone] = parts(glyph && value ? value : fallback(seed, project))
  async function upload(picture: File) {
    wait(true)
    warn('')
    try {
      if (picture.size > 8 * 1024 * 1024 || !['image/png', 'image/jpeg', 'image/webp'].includes(picture.type))
        throw Error()
      const image = await createImageBitmap(picture)
      try {
        const side = project ? Math.max(image.width, image.height) : Math.min(image.width, image.height)
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 96
        const ctx = canvas.getContext('2d')!
        ctx.imageSmoothingQuality = 'high'
        const w = (image.width * 96) / side,
          h = (image.height * 96) / side
        ctx.drawImage(image, (96 - w) / 2, (96 - h) / 2, w, h)
        const src = canvas.toDataURL('image/png')
        if (src.length > 65536) throw Error()
        set(src)
        toggle(false)
      } finally {
        image.close()
      }
    } catch {
      warn('8MB 이하의 PNG, JPEG 또는 WebP 이미지를 선택하세요.')
    } finally {
      wait(false)
    }
  }
  return (
    <div className="mark-editor">
      <input
        type="hidden"
        name={project ? 'projectIcon' : 'botIcon'}
        value={selected === undefined ? (original ? '' : (preset ?? '')) : (selected ?? 'reset')}
      />
      {project ? (
        <div className="project-art">
          <button
            type="button"
            className="plain"
            aria-label="프로젝트 아이콘 이미지 선택"
            disabled={pending}
            onClick={() => file.current?.click()}
          >
            <Mark seed={seed} value={value} project />
          </button>
          <div>
            <strong>프로젝트 아이콘</strong>
            <div className="art-options">
              <button type="button" disabled={pending} onClick={() => file.current?.click()}>
                {pending ? '불러오는 중…' : '이미지 선택'}
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  set(null)
                  toggle(false)
                  warn('')
                }}
              >
                자동 찾기
              </button>
              <button type="button" aria-expanded={open} onClick={() => toggle(!open)}>
                {open ? '접기' : '심볼·색상'}
              </button>
            </div>
          </div>
          {(!value || selected === null) && (
            <small>저장할 때 폴더에서 아이콘을 찾고, 없으면 프로젝트 이름을 두 글자로 줄여 표시합니다.</small>
          )}
        </div>
      ) : (
        <button
          type="button"
          className="plain mark-select"
          aria-label={title + ' 변경'}
          aria-expanded={open}
          onClick={() => toggle(!open)}
        >
          <Mark seed={seed} value={value} project={project} />
          <span>
            {title}
            <small>{open ? '접기' : '캐릭터, 심볼 또는 사진'}</small>
          </span>
          <ChevronDown />
        </button>
      )}
      <input
        hidden
        disabled={pending}
        ref={file}
        type="file"
        aria-label={title + ' 이미지'}
        accept="image/png,image/jpeg,image/webp"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void upload(f)
        }}
      />
      {open && (
        <div className="mark-options">
          {!project && (
            <>
              <span className="palette-label">캐릭터</span>
              <div className="glyphs crew">
                {crew.map((label, i) => (
                  <button
                    type="button"
                    key={label}
                    disabled={pending}
                    aria-label={label + ' 선택'}
                    title={label}
                    aria-pressed={value === 'crew:' + i}
                    onClick={() => set('crew:' + i)}
                  >
                    <Mark value={'crew:' + i} seed="" />
                  </button>
                ))}
              </div>
              <span className="palette-label">심볼</span>
            </>
          )}
          <div className="glyphs">
            {(project ? labels : bots).map((label, i) => (
              <button
                type="button"
                key={label}
                disabled={pending}
                aria-label={label + ' 선택'}
                title={label}
                aria-pressed={n === i && glyph}
                onClick={() => set(i + ':' + tone)}
              >
                <Mark value={i + ':' + tone} project={project} seed="" />
              </button>
            ))}
          </div>
          <div className="tones">
            {colors.map(([label], i) => (
              <button
                type="button"
                disabled={pending}
                aria-label={label + ' 색상'}
                key={label}
                title={label}
                className={'tone-' + i}
                aria-pressed={glyph && tone === i}
                onClick={() => set(n + ':' + i)}
              >
                <span>{glyph && tone === i && <Check />}</span>
              </button>
            ))}
          </div>
          {!project && (
            <div className="mark-actions">
              <button type="button" disabled={pending} onClick={() => file.current?.click()}>
                <Upload />
                {pending ? '불러오는 중…' : '이미지 업로드'}
              </button>
              <button
                type="button"
                className="plain"
                disabled={pending}
                onClick={() => {
                  set(preset ?? null)
                  warn('')
                }}
              >
                기본값
              </button>
            </div>
          )}
        </div>
      )}
      {error && <small role="alert">{error}</small>}
    </div>
  )
}
