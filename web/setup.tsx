import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowRight, Check, Folder, UserRound } from 'lucide-react'
import { Access, Appearance, Environment, FolderPicker, preference } from './device.tsx'
import { MarkPicker, readIcon } from './marks.tsx'
import { ErrorNote, useOrbit } from './ui.tsx'

import { TerminalImports } from './terminal-settings.tsx'
import { EngineFields, type Selection } from './engines.tsx'
import { engineNames } from '../shared/preferences.ts'
const steps = ['작업 환경', '실행 설정', '시작하기']
import { Avatar } from './ui.tsx'
import { botLabel } from './builtin-labels.ts'
import { Language } from './language.tsx'
export function ProjectFields() {
  const windows = useOrbit().state.tools?.platform === 'win32'
  const [name, setName] = useState('')
  const [folder, setFolder] = useState('')
  function pick(path: string) {
    const base = (value: string) => value.trim().split(/[\\/]/).filter(Boolean).at(-1)?.slice(0, 72) ?? ''
    if (!name.trim() || name === base(folder)) setName(base(path))
    setFolder(path)
  }
  return (
    <>
      <div className="folder-group">
        <label htmlFor="orbit-folder">호스트 폴더 경로</label>
        <div className="folder-field">
          <input
            data-first
            id="orbit-folder"
            required
            name="folder"
            value={folder}
            maxLength={4096}
            onChange={(e) => pick(e.target.value)}
            placeholder={windows ? 'C:\\Users\\…' : '/Users/…'}
          />
          <FolderPicker onPick={pick} />
        </div>
        <small>기존 폴더를 그대로 연결합니다. Git 저장소는 필요하지 않습니다.</small>
      </div>
      <label>
        프로젝트 이름
        <input
          required
          name="name"
          maxLength={72}
          placeholder="예: Moonlight"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <MarkPicker project seed={name} />
    </>
  )
}
export function Setup({ connected }: { connected: boolean }) {
  const { state, go, busy, execute, clear } = useOrbit()
  const [step, change] = useState(() => Math.min(steps.length - 1, Math.max(0, parseInt(preference('step') || '0', 10) || 0)))
  const [selection, select] = useState<Selection>({
    engine: state.policy?.engine ?? 'orbit',
    computer: state.policy?.computer ?? 'cua',
  })
  const valid =
    (selection.engine === 'orbit' || state.tools?.engines?.includes(selection.engine!)) &&
    (selection.computer !== 'agent' || state.tools?.geist?.includes(selection.engine!))
  const [project, choose] = useState(false)
  const main = state.threads.find((t) => t.main)
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    title.current?.focus({ preventScroll: true })
    title.current?.closest('.setup-pane')?.scrollTo(0, 0)
  }, [step])
  function move(next: number) {
    clear()
    preference('step', String(next))
    change(next)
  }
  async function finish(page: 'inbox' | 'thread' | 'project', id?: string) {
    if (!(await execute({ type: 'preferences.host', patch: { onboarded: true } }))) return
    preference('step', '')
    go(page, id)
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (step !== 2 || busy || !connected) return
    if (!project) {
      if (main) finish('thread', main.id)
      return
    }
    const data = new FormData(e.currentTarget)
    const id = await execute({
      type: 'project.add',
      icon: readIcon(data, true),
      id: String(data.get('name')).trim(),
      folder: String(data.get('folder')).trim(),
      packs: [],
      group: null,
    })
    if (id) finish('project', id)
  }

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
          <button
            className="plain skip"
            disabled={busy || !connected}
            onClick={() => (main ? finish('thread', main.id) : finish('inbox'))}
          >
            건너뛰기
          </button>
        </div>
        <div className="setup-body">
          <small className="mobile-steps">
            {step + 1} / 3　{steps[step]}
          </small>
          <h1 ref={title} tabIndex={-1}>
            {
              [
                'orbit 시작하기',
                state.tools?.platform === 'win32' ? '엔진과 Windows 앱 제어' : '엔진과 Mac 앱 제어',
                '어디서 시작할까요?',
              ][step]
            }
          </h1>
          <div className="step-stage" key={step}>
            {step === 0 ? (
              <>
                <p>
                  모든 대화와 작업 기록은 호스트에 저장됩니다.{' '}
                  {state.webUrl || state.serveUrl
                    ? '다른 기기에서도 같은 워크스페이스를 이어갈 수 있습니다.'
                    : '봇과 프로젝트별로 독립된 대화를 이어갈 수 있습니다.'}
                </p>
                <Environment />
                <label>언어<Language /></label>
                <Appearance />
                <TerminalImports />
              </>
            ) : step === 1 ? (
              <>
                <p>모든 기기에 함께 적용됩니다. 봇마다 다른 엔진과 도구를 지정할 수 있습니다.</p>
                <EngineFields value={selection} change={select} />
                {selection.computer === 'cua' && <Access />}
              </>
            ) : (
              <>
                <p>
                  {project
                    ? '작업할 폴더를 연결하면 그 안에서 여러 대화를 시작할 수 있습니다.'
                    : '필요한 일을 이야기하세요. 다른 봇이 필요하면 메인 봇이 역할을 제안하고, 확인한 봇만 추가합니다.'}
                </p>
                <div className="segment kind" role="group" aria-label="시작 방식">
                  <button
                    aria-pressed={!project}
                    onClick={() => {
                      clear()
                      choose(false)
                    }}
                  >
                    <UserRound />
                    메인 봇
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
                  {!project && main && (
                    <div className="intro-main">
                      <Avatar thread={main} />
                      <div>
                        <b>{botLabel(main)}</b>
                        <small>
                          메인 봇 · {engineNames[main.policy?.engine ?? state.policy?.engine ?? 'orbit']}
                        </small>
                      </div>
                    </div>
                  )}
                  <fieldset hidden={!project} disabled={!project}>
                    <ProjectFields />
                  </fieldset>
                </form>
              </>
            )}
          </div>
          {!connected && <p role="alert">호스트 연결이 끊어졌습니다. 연결되면 계속할 수 있습니다.</p>}
          <ErrorNote />
          <footer>
            {step > 0 && (
              <button className="plain" disabled={busy} onClick={() => move(step - 1)}>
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
                disabled={!connected || busy || (!project && !main)}
              >
                {project ? '폴더 연결하기' : '메인 봇과 대화하기'}
                <ArrowRight />
              </button>
            ) : (
              <button
                key="next"
                type="button"
                className="primary"
                disabled={busy || !connected || (step === 1 && !valid)}
                onClick={async (event) => {
                  event.preventDefault()
                  if (
                    step === 1 &&
                    !(await execute({
                      type: 'preferences.host',
                      patch: { engine: selection.engine!, computer: selection.computer! },
                    }))
                  )
                    return
                  move(step + 1)
                }}
              >
                {step === 1 ? '저장하고 계속' : '계속'}
                <ArrowRight />
              </button>
            )}
          </footer>
        </div>
      </main>
    </div>
  )
}
