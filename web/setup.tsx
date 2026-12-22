import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowRight, Check, Folder, UserRound } from 'lucide-react'
import { Access, Appearance, Environment, FolderPicker, preference } from './device.tsx'
import { MarkPicker, readIcon } from './marks.tsx'
import { ErrorNote, useOrbit } from './ui.tsx'

const steps = ['작업 환경', 'Mac 권한', '시작하기']
const roles = [
  ['업무 비서', '일정을 정리하고 오늘 할 일의 우선순위를 제안합니다. 외부에 연락하기 전에 승인을 받습니다.'],
  ['리서처', '출처를 확인해 핵심 내용을 요약하고, 확인된 사실과 추정을 구분합니다.'],
  ['개발자', '작업 폴더의 지침을 따르고 변경한 내용과 검증 결과를 보고합니다.'],
]
export function ProjectFields() {
  const [name, setName] = useState('')
  const [folder, setFolder] = useState('')
  function pick(path: string) {
    if (!name.trim() || name === folder.split('/').pop()) setName(path.split('/').pop()?.slice(0, 72) ?? '')
    setFolder(path)
  }
  return (
    <>
      <label>
        프로젝트 이름
        <input
          data-first
          required
          name="name"
          maxLength={72}
          placeholder="예: Moonlight"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <div className="folder-group">
        <label htmlFor="orbit-folder">Mac의 폴더 경로</label>
        <div className="folder-field">
          <input
            id="orbit-folder"
            required
            name="folder"
            value={folder}
            maxLength={4096}
            onChange={(e) => setFolder(e.target.value)}
            placeholder="/Users/…"
          />
          <FolderPicker onPick={pick} />
        </div>
        <small>기존 폴더를 그대로 연결합니다. Git 저장소는 필요하지 않습니다.</small>
      </div>
    </>
  )
}
export function Setup({ connected }: { connected: boolean }) {
  const { state, go, busy, execute, clear } = useOrbit()
  const [step, change] = useState(() => Math.max(0, steps.indexOf(preference('step') || '')))
  const [project, choose] = useState(false)
  const [name, setName] = useState(roles[0][0])
  const [role, setRole] = useState(roles[0][1])
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    title.current?.focus({ preventScroll: true })
    title.current?.closest('.setup-pane')?.scrollTo(0, 0)
  }, [step])
  function move(next: number) {
    clear()
    preference('step', steps[next])
    change(next)
  }
  function finish(page: 'inbox' | 'thread' | 'project', id?: string) {
    preference('welcome', 'done')
    preference('step', '')
    go(page, id)
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (step !== 2 || busy || !connected) return
    const data = new FormData(e.currentTarget)
    const id = await execute(
      project
        ? {
            type: 'project.add',
            icon: readIcon(data, true),
            id: String(data.get('name')).trim(),
            folder: String(data.get('folder')).trim(),
            packs: [],
            group: null,
          }
        : {
            type: 'staff.add',
            name: name.trim(),
            role: role.trim(),
            project: null,
            icon: readIcon(data, false),
          },
    )
    if (id) finish(project ? 'project' : 'thread', id)
  }
  const canSkip = state.tools?.cuaReady || state.mode === 'preview' || state.mode === 'offline'
  return (
    <div className="setup">
      <div className="setup-art">
        <div className="wordmark">
          <img src="/axis.svg" alt="" />
          orbit
        </div>
        <img className="planet" src="/planet.webp" alt="" />
      </div>
      <main className="setup-pane">
        <div className="setup-rail">
          <div className="wordmark">
            <img src="/axis.svg" alt="" />
            orbit
          </div>
          <ol aria-label="시작 단계">
            {steps.map((label, i) => (
              <li
                key={label}
                aria-current={i === step ? 'step' : undefined}
                className={i < step ? 'visited' : ''}
              >
                <button className="plain" disabled={i >= step || busy} onClick={() => move(i)}>
                  <span>{i < step ? <Check /> : i + 1}</span>
                  {label}
                </button>
              </li>
            ))}
          </ol>
          <button className="plain skip" disabled={busy} onClick={() => finish('inbox')}>
            {state.threads.length ? '받은함으로' : '건너뛰기'}
          </button>
        </div>
        <div className="setup-body">
          <small className="mobile-steps">
            {step + 1} / 3　{steps[step]}
          </small>
          <h1 ref={title} tabIndex={-1}>
            {['orbit에 오신 걸 환영해요', 'Mac 앱도 맡길까요?', '무엇부터 시작할까요?'][step]}
          </h1>
          {step === 0 ? (
            <>
              <p>
                봇과 나눈 대화와 작업 기록은 이 Mac에 저장됩니다.{' '}
                {state.serveUrl
                  ? '다른 기기에서도 같은 대화를 이어갈 수 있어요.'
                  : '봇과 프로젝트별로 대화를 이어갈 수 있어요.'}
              </p>
              <Environment />
              <Appearance />
            </>
          ) : step === 1 ? (
            <>
              <p>
                봇이 Mac 앱을 보고 조작할 때만 두 권한이 필요해요. 대화와 프로젝트 작업은 권한 없이도 시작할
                수 있어요.
              </p>
              <Access />
            </>
          ) : (
            <>
              <p>
                {project
                  ? '작업할 폴더를 연결하면 그 안에서 여러 대화를 시작할 수 있어요.'
                  : '봇마다 대화 하나와 전용 작업 폴더를 만듭니다. 역할은 나중에도 바꿀 수 있어요.'}
              </p>
              <div className="segment kind" role="group" aria-label="시작 방식">
                <button
                  aria-pressed={!project}
                  onClick={() => {
                    clear()
                    choose(false)
                  }}
                >
                  <UserRound />봇 추가
                </button>
                <button
                  aria-pressed={project}
                  onClick={() => {
                    clear()
                    choose(true)
                  }}
                >
                  <Folder />
                  폴더 연결
                </button>
              </div>
              <form id="first-task" onSubmit={submit}>
                <div hidden={project}>
                  <div className="presets">
                    {roles.map(([title, description]) => (
                      <button
                        type="button"
                        key={title}
                        aria-pressed={name === title && role === description}
                        onClick={() => {
                          setName(title)
                          setRole(description)
                        }}
                      >
                        {title}
                      </button>
                    ))}
                  </div>
                  <MarkPicker
                    seed={name}
                    preset={name === '개발자' ? '12:0' : name === '리서처' ? 'crew:1' : 'crew:0'}
                  />
                  <label>
                    봇 이름
                    <input
                      disabled={project}
                      required
                      value={name}
                      maxLength={72}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </label>
                  <label>
                    맡길 일
                    <textarea
                      disabled={project}
                      required
                      value={role}
                      rows={3}
                      maxLength={12000}
                      onChange={(e) => setRole(e.target.value)}
                    />
                  </label>
                </div>
                <fieldset hidden={!project} disabled={!project}>
                  <MarkPicker project preset="0:7" />
                  <ProjectFields />
                </fieldset>
              </form>
            </>
          )}
          {!connected && <p role="alert">Mac과 연결이 끊어졌습니다. 연결되면 계속할 수 있어요.</p>}
          <ErrorNote />
          <footer>
            {step > 0 && (
              <button
                className="plain"
                disabled={busy}
                onClick={() => move(step === 2 && canSkip ? 0 : step - 1)}
              >
                <ArrowLeft />
                이전
              </button>
            )}
            {step === 2 ? (
              <button
                key="create"
                className="primary"
                type="submit"
                form="first-task"
                disabled={!connected || busy || (!project && (!name.trim() || !role.trim()))}
              >
                {project ? '폴더 연결하기' : '봇 추가하고 대화하기'}
                <ArrowRight />
              </button>
            ) : (
              <button
                key="next"
                type="button"
                className="primary"
                onClick={(event) => {
                  event.preventDefault()
                  move(step === 0 && !canSkip ? 1 : 2)
                }}
              >
                {step === 1 && !state.tools?.cuaReady ? '나중에 설정' : '계속'}
                <ArrowRight />
              </button>
            )}
          </footer>
        </div>
      </main>
    </div>
  )
}
