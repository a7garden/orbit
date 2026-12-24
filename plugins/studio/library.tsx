import { useEffect, useState, type ReactNode } from 'react'
import { Dropdown } from '../../web/dropdown.tsx'
import { useOrbit } from '../../web/ui.tsx'
import type { PageContent } from '../../shared/model.ts'
import { AppFrame } from './frame.tsx'
import type { Design, Library } from './contract.ts'
import './studio.css'

const example = `<!doctype html>
<html lang="ko"><meta charset="utf-8">
<style>
html { color-scheme: light dark }
body { font: 16px system-ui; padding: 2rem; background:Canvas; color:CanvasText }
output { display:block; font-size: 4rem; margin: 1rem 0 }
button { font:inherit; padding: .5rem 1rem }
</style>
<main>오늘 마친 일
<output></output>
<button>하나 더</button></main>
<script>
const count = document.querySelector('output')
function render() {
  const main = document.querySelector('main')
  if (orbit.view === 'home') {
    main.replaceChildren(orbit.project)
    for (const page of orbit.pages) {
      const link = document.createElement('button')
      link.textContent = page.name
      link.onclick = () => orbit.open(page.id)
      main.append(document.createElement('p'), link)
    }
  } else if (orbit.view === 'page') {
    main.textContent = '항목 ' + orbit.items.length + '개'
  } else count.value = orbit.state.count ?? 0
}
render()
addEventListener('orbitchange', render)
if (orbit.view === 'canvas' || orbit.preview) document.querySelector('button').onclick = async () => {
  await orbit.save({...orbit.state, count:Number(count.value)+1})
}
</script></html>`
async function read<T>(path: string): Promise<T> {
  const response = await fetch('/api/studio' + path, { headers: { 'X-Orbit-Client': '1' } })
  if (!response.ok) throw Error()
  return response.json()
}
type Props = { project: string; page?: PageContent; children?: ReactNode }
export function Viewer(props: Props) {
  return <LibraryView key={props.page?.id ?? props.project} {...props} />
}
function LibraryView({ project, page, children }: Props) {
  const { state, execute, go, busy } = useOrbit()
  const [library, set] = useState<Library>()
  const [error, fail] = useState(false)
  const [editing, edit] = useState(false)
  const [design, load] = useState<Design>()
  const [selection, select] = useState('')
  const [source, write] = useState(example)
  const [name, rename] = useState('오늘 마친 일')
  const [preview, show] = useState('')
  const [draft, review] = useState<Design>()
  const [parent, base] = useState<string>()
  useEffect(() => {
    let active = true
    read<Library>('?' + new URLSearchParams({ project }))
      .then((v) => {
        if (active) {
          set(v)
          fail(false)
        }
      })
      .catch(() => {
        if (active) fail(true)
      })
    return () => {
      active = false
    }
  }, [project, state.studioRevision])
  const pinned = library?.bindings[page?.id ?? 'home'] ?? ''
  useEffect(() => {
    let active = true
    if (pinned)
      read<Design>('/' + pinned)
        .then((v) => {
          if (active) load(v)
        })
        .catch(() => {
          if (active) fail(true)
        })
    return () => {
      active = false
    }
  }, [pinned])
  const current = design && design.id === pinned ? design : undefined
  function start(value?: Design, isDraft = false) {
    edit(true)
    show('')
    select('')
    review(isDraft ? value : undefined)
    base(isDraft ? (value?.parent ?? undefined) : value?.id)
    write(value?.html ?? example)
    rename(value?.name ?? '오늘 마친 일')
  }
  function close() {
    edit(false)
    show('')
    select('')
    review(undefined)
  }
  async function bind(release: string | null) {
    if (await execute({ type: 'studio.bind', project, page: page?.id, previous: pinned || null, release }))
      close()
  }
  async function open(release: string) {
    const id = await execute({ type: 'studio.open', project, release, name })
    if (id) {
      close()
      go('page', id)
    }
  }
  const drafts = library?.drafts.filter((d) => !page || d.parent === pinned) ?? []
  async function publish() {
    const release = await execute({
      type: 'studio.publish',
      project,
      parent,
      name,
      html: source,
      draft: draft?.id,
    })
    if (!release) return
    review(undefined)
    if (page || (pinned && parent === pinned)) await bind(release)
    else await open(release)
  }
  return (
    <>
      <div className="canvas-controls">
        {current && current.name !== page?.name && <strong>{current.name}</strong>}
        {pinned && (
          <button disabled={busy} onClick={() => void bind(null)}>
            기본 화면
          </button>
        )}
        <button aria-expanded={editing} onClick={() => (editing ? close() : start(current))}>
          {editing ? '닫기' : page ? '다른 앱으로 열기' : '자유 앱'}
          {drafts.length ? ' · 초안 ' + drafts.length : ''}
        </button>
      </div>
      {error && <p role="alert">앱 보관함을 불러오지 못했습니다. 새로고침하세요.</p>}
      {editing && (
        <section className="canvas-editor">
          <h3>{page ? '페이지 화면 선택' : '자유 앱 보관함'}</h3>
          {drafts.map((d) => (
            <div key={d.id} className="canvas-controls">
              <button onClick={() => start(d, true)}>초안 검토 · {d.name}</button>
              <button
                disabled={busy}
                onClick={async () => {
                  if ((await execute({ type: 'studio.dismiss', project, draft: d.id })) && draft?.id === d.id)
                    start()
                }}
              >
                초안 삭제
              </button>
            </div>
          ))}
          <Dropdown
            aria-label="저장한 앱과 버전"
            value={selection}
            onChange={async (e) => {
              const id = e.target.value
              if (!id.trim()) {
                start()
                return
              }
              try {
                const d = await read<Design>('/' + id)
                start(d)
                select(id)
              } catch {
                fail(true)
              }
            }}
          >
            <option value="">{draft ? '초안 편집' : parent ? '버전 편집' : '새 앱 만들기'}</option>
            {library?.releases.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} · {new Date(d.created).toLocaleString()} · {d.id.slice(0, 6)}
              </option>
            ))}
          </Dropdown>
          <label>
            앱 이름
            <input
              value={name}
              maxLength={72}
              onChange={(e) => {
                rename(e.target.value)
                select('')
              }}
            />
          </label>
          <label>
            HTML
            <textarea
              spellCheck={false}
              value={source}
              maxLength={65536}
              onChange={(e) => {
                write(e.target.value)
                show('')
                select('')
              }}
            />
          </label>
          <p className="hint">
            봇의 앱 편집을 허용한 프로젝트 대화에서 화면을 요청하거나 HTML을 입력하세요. 미리보기에서는 실제
            데이터를 쓰지 않습니다.
          </p>
          <div className="canvas-controls">
            <button disabled={!source.trim()} onClick={() => show(preview ? '' : source)}>
              {preview ? '미리보기 닫기' : '미리보기'}
            </button>
            {(parent || draft) && <button onClick={() => start()}>새 앱 만들기</button>}
          </div>
          {preview && (
            <>
              <AppFrame preview project="미리보기" html={preview} />
              <p className="hint">
                저장한 코드는 모든 프로젝트에서 볼 수 있습니다. 비밀이나 개인정보는 넣지 마세요. 적용한 앱은{' '}
                {page
                  ? page.definition.kind === 'canvas'
                    ? '이 페이지 데이터를 읽고 바꿀 수 있습니다.'
                    : '이 페이지 데이터를 읽습니다.'
                  : '새 페이지 데이터를 읽고 바꿀 수 있습니다. 프로젝트 기본 화면으로 쓰면 페이지 목록만 읽습니다.'}
              </p>
              <div className="canvas-controls">
                {selection ? (
                  <>
                    <button className="primary" disabled={busy} onClick={() => void bind(selection)}>
                      {page ? '이 버전으로 열기' : '프로젝트 기본 화면으로 지정'}
                    </button>
                    {!page && (
                      <button disabled={busy} onClick={() => void open(selection)}>
                        새 페이지로 열기
                      </button>
                    )}
                  </>
                ) : (
                  <button className="primary" disabled={busy || !name.trim()} onClick={() => void publish()}>
                    {page || (pinned && parent === pinned)
                      ? '새 버전 저장 및 적용'
                      : '저장하고 새 페이지 열기'}
                  </button>
                )}
              </div>
            </>
          )}
        </section>
      )}
      {current ? <AppFrame key={current.id} project={project} page={page} html={current.html} /> : children}
    </>
  )
}
