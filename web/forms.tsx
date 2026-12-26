import { Dropdown } from './dropdown.tsx'
import { askConfirm } from './confirm.ts'
import { EngineFields, type Selection } from './engines.tsx'
import { forThread } from '../shared/preferences.ts'
import { SearchMessages, Delegate } from './search.tsx'
import { newAgentSurface } from '../shared/preferences.ts'
import { openAs, surfaceValue } from './preferences.ts'
import { RoomForm } from './rooms.tsx'
import { trail } from '../plugins/projects/groups.ts'
import { ProjectSettings } from '../plugins/projects/projects.tsx'
import { ModelDialog, Usage } from './pi-controls.tsx'
import { useState, type FormEvent } from 'react'
import { autoIcon } from '../shared/identity.ts'
import { Plus } from 'lucide-react'
import { weeklyClock } from '../shared/weekly-clock.ts'
import { dayNames, type Schedule, type Command } from '../shared/model.ts'
import { Dialog, Save, type Sheet, useOrbit, Switcher } from './ui.tsx'
import { Access, mac, windowsApp } from './device.tsx'
import { MarkPicker, readIcon, ProjectMark } from './marks.tsx'
import { ProjectFields } from './setup.tsx'
import { RunDetail } from '../plugins/activity/operations.tsx'

function field(data: FormData, key: string) {
  return String(data.get(key) ?? '').trim()
}
function Name({
  value,
  placeholder,
  label = '이름',
  locked = false,
}: {
  value?: string
  placeholder?: string
  label?: string
  locked?: boolean
}) {
  return (
    <label>
      {label}
      <input
        data-first={!locked || undefined}
        required
        name="name"
        maxLength={72}
        readOnly={locked}
        defaultValue={value}
        placeholder={placeholder}
      />
    </label>
  )
}
function Instructions({
  value = '',
  label = '지침',
  required = false,
}: {
  value?: string
  label?: string
  required?: boolean
}) {
  return (
    <label>
      {label}
      <textarea required={required} rows={5} name="instructions" defaultValue={value} maxLength={12000} />
    </label>
  )
}

function NativeTarget({ sheet }: { sheet: Extract<Sheet, { kind: 'nativeTarget' }> }) {
  const { state, edit } = useOrbit()
  const [app, setApp] = useState(sheet.app ?? '')
  const [pickerError, warn] = useState(false)
  const ready = sheet.agent || (state.tools?.cua && state.tools.cuaReady)
  const valid = app.trim() && app.length <= 60 && !/\p{Cc}/u.test(app)
  return (
    <Dialog title="앱 조작 요청">
      <p className="hint">
        봇이 직접 클릭하거나 입력해야 할 때만 앱을 지정하세요. 메시지를 보낸 뒤 승인해야 실행됩니다.
      </p>
      {!ready ? (
        <Access />
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!valid) return
            edit(null)
            sheet.select(app.trim())
          }}
        >
          <div className="folder-group">
            <label htmlFor="native-target">조작할 앱</label>
            <div className="folder-field">
              <input
                id="native-target"
                data-first
                required
                maxLength={60}
                placeholder="예: 계산기"
                value={app}
                onChange={(e) => {
                  warn(false)
                  setApp(e.target.value)
                }}
              />
              {(mac || windowsApp) && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const target = windowsApp
                        ? await windowsApp.target()
                        : await mac?.postMessage('pick-app')
                      if (typeof target === 'string') {
                        if (target.length > 60 || /\p{Cc}/u.test(target)) throw Error()
                        setApp(target)
                        warn(false)
                      }
                    } catch {
                      warn(true)
                    }
                  }}
                >
                  앱 선택…
                </button>
              )}
            </div>
            {pickerError && <small role="alert">앱 이름을 직접 입력하세요.</small>}
          </div>
          <small className="hint">이번 메시지에만 적용됩니다. 할 일은 메시지에 적어 주세요.</small>
          <Save label={sheet.app ? '대상 변경' : '메시지에 추가'} disabled={!valid} />
        </form>
      )}
    </Dialog>
  )
}

export function Forms({ sheet: s }: { sheet: Sheet }) {
  const { state, edit, go, execute } = useOrbit()
  const [confirmArchive, confirm] = useState(false)
  const [selection, select] = useState<Selection>({
    engine: s.kind === 'staff' ? (s.staff?.policy?.engine ?? null) : null,
    computer: s.kind === 'staff' ? (s.staff?.policy?.computer ?? null) : null,
  })
  const [botName, setBotName] = useState('')
  if (s.kind === 'search') return <SearchMessages thread={s.thread} initial={s.query} />
  if (s.kind === 'projectSettings') return <ProjectSettings id={s.project} />
  if (s.kind === 'delegate') return <Delegate run={s.run} />
  if (s.kind === 'room') return <RoomForm room={s.room} initial={s.initial} />
  if (s.kind === 'model') return <ModelDialog thread={s.thread} />
  if (s.kind === 'usage')
    return (
      <Dialog title="사용량과 한도">
        <Usage thread={s.thread} />
      </Dialog>
    )
  if (s.kind === 'nativeTarget') return <NativeTarget sheet={s} />
  if (s.kind === 'messageFile')
    return (
      <Dialog title={s.name}>
        <p className="hint">전송하면 아래 내용이 메시지와 함께 대화 기록에 남습니다.</p>
        <pre className="message-file-text">{s.text}</pre>
      </Dialog>
    )
  if (s.kind === 'switch') return <Switcher />
  if (s.kind === 'run') return <RunDetail id={s.id} />
  if (s.kind === 'automation') return <AutomationForm sheet={s} />
  const groupOptions = state.groups.map((g) => (
    <option
      key={g.id}
      value={g.id}
      disabled={
        s.kind === 'group' &&
        !!s.group &&
        trail(state.groups, g.id).some((parent) => parent.id === s.group?.id)
      }
    >
      {g.id}
    </option>
  ))
  const groupSelect = (parent?: string | null) => (
    <label>
      {s.kind === 'group' ? '상위 그룹' : '프로젝트 그룹'}
      <Dropdown name="group" defaultValue={parent ?? ''}>
        <option value="">없음</option>
        {groupOptions}
      </Dropdown>
    </label>
  )
  let fields, title: string
  let save = '저장'
  switch (s.kind) {
    case 'staff':
      title = s.staff ? '봇 설정' : s.offer ? '봇 제안 수정' : '봇 추가'
      if (!s.staff) save = s.offer ? '봇 만들기' : '봇 추가'
      fields = (
        <>
          <MarkPicker
            original={s.staff?.icon}
            seed={s.staff?.name}
            preset={
              s.staff
                ? undefined
                : (s.offer?.icon ??
                  autoIcon(
                    botName,
                    false,
                    state.threads.map((t) => t.icon),
                  ))
            }
          />
          {s.staff?.main === 1 && <small>메인 봇은 항상 봇 목록 맨 위에 표시됩니다.</small>}
          <Name value={s.staff?.name ?? s.offer?.name} label="봇 이름" placeholder="예: 운영실장" />
          <label>
            어떤 일을 맡길까요?
            <textarea
              required
              rows={5}
              name="role"
              maxLength={12000}
              defaultValue={s.staff?.role ?? s.offer?.role}
              placeholder="맡길 일과 보고 방식, 지켜야 할 기준을 적어 주세요."
            />
          </label>
          <EngineFields bot value={selection} change={select} />
          {s.staff && !s.staff.main && !s.staff.archived ? (
            <div className="archive-action">
              {confirmArchive ? (
                <>
                  <small>
                    대화 기록은 유지되고 담당 자동화는 일시 정지됩니다. 복원 후 자동화는 직접 재개하세요.
                  </small>
                  <button
                    type="button"
                    onClick={async () => {
                      if (await execute({ type: 'staff.archive', id: s.staff!.id, archived: true }))
                        go('inbox')
                    }}
                  >
                    보관하고 자동화 정지
                  </button>
                </>
              ) : (
                <button type="button" className="plain" onClick={() => confirm(true)}>
                  봇 보관
                </button>
              )}
            </div>
          ) : null}
          {s.staff ? (
            <p className="hint">
              작업 위치 · {s.staff.project ?? '봇 전용 폴더'}
              <br />
              역할을 바꿔도 대화 기록은 유지됩니다.
            </p>
          ) : (
            <label>
              작업 위치
              <Dropdown name="project" defaultValue={s.offer?.project ?? s.project ?? ''}>
                <option value="">봇 전용 폴더</option>
                {state.projects.map((p) => (
                  <option key={p.id}>{p.id}</option>
                ))}
              </Dropdown>
              <small>
                프로젝트를 선택하면 해당 폴더에서 그룹 지침을 따릅니다. 생성 후에는 작업 위치가 고정됩니다.
              </small>
            </label>
          )}
        </>
      )
      break
    case 'project':
      title = s.project ? '프로젝트 설정' : '프로젝트 추가'
      if (!s.project) save = '폴더 추가'
      fields = (
        <>
          {s.project && <MarkPicker project original={s.project.icon} seed={s.project.id} />}
          {s.project ? (
            <>
              <Name value={s.project.id} locked label="프로젝트 이름" />
              <label>
                호스트 폴더 경로
                <input
                  name="folder"
                  readOnly={s.project.id === state.homeProject}
                  defaultValue={s.project.folder}
                />
                {s.project.id !== state.homeProject && (
                  <small>
                    폴더를 옮겼다면 새 경로를 입력하세요. 진행 중인 대화가 없어야 하고, 기존 대화는 새
                    폴더에서 이어집니다.
                  </small>
                )}
              </label>
            </>
          ) : (
            <ProjectFields />
          )}
          {(!s.project || s.project.id !== state.homeProject) && groupSelect(s.project?.group_id ?? s.parent)}
          <Instructions label="이 프로젝트에만 적용할 지침" value={s.project?.instructions ?? ''} />
          {state.packs.length > 0 && (
            <fieldset>
              <legend>공유 규칙</legend>
              {state.packs.map((p) => (
                <label className="check" key={p.id}>
                  <input
                    type="checkbox"
                    name="packs"
                    value={p.id}
                    defaultChecked={s.project?.packs.includes(p.id)}
                  />
                  {p.id}
                </label>
              ))}
            </fieldset>
          )}
        </>
      )
      break
    case 'group':
      title = s.group ? '그룹 설정' : '그룹 추가'
      if (!s.group) save = '그룹 추가'
      fields = (
        <>
          <Name value={s.group?.id} locked={!!s.group} label="그룹 이름" placeholder="예: Game Studio" />
          {groupSelect(s.group?.parent ?? s.parent)}
          <Instructions value={s.group?.instructions} label="하위 프로젝트에 적용할 지침" />
        </>
      )
      break
    case 'pack':
      title = s.pack ? '공유 규칙 수정' : '공유 규칙 추가'
      fields = (
        <>
          <Name value={s.pack} locked={!!s.pack} label="규칙 이름" placeholder="예: 배포 전 점검" />
          <Instructions required value={state.packs.find((p) => p.id === s.pack)?.instructions} />
        </>
      )
      break
    case 'rename':
      title = '대화 이름 변경'
      fields = (
        <label>
          대화 이름
          <input
            data-first
            required
            name="name"
            maxLength={72}
            defaultValue={s.thread.name}
            onFocus={(e) => e.currentTarget.select()}
          />
        </label>
      )
      break
    case 'session':
      title = s.project ? '프로젝트 대화 시작' : '새 대화'
      save = '대화 시작'
      fields = (
        <>
          {s.project ? (
            <span className="line">
              <ProjectMark project={state.projects.find((p) => p.id === s.project) ?? { id: s.project }} />
              {s.project}
            </span>
          ) : (
            <label>
              작업 위치
              <Dropdown name="project" defaultValue={state.homeProject ?? ''}>
                <option value="">개인 대화 · 전용 폴더</option>
                {state.projects.map((p) => (
                  <option key={p.id}>{p.id}</option>
                ))}
              </Dropdown>
              <small>
                {state.homeProject
                  ? `${state.homeProject}에서는 폴더를 연결하지 않고도 일상적인 작업을 시작할 수 있습니다.`
                  : '기존 봇 대화와 분리된 새 Pi 세션을 사용합니다.'}
              </small>
            </label>
          )}
          {s.configure || !state.policy?.autoTitle ? (
            <label>
              대화 이름 (선택)
              <input
                data-first
                name="name"
                maxLength={72}
                placeholder={state.policy?.autoTitle ? '첫 메시지로 이름 짓기' : '새 대화'}
              />
            </label>
          ) : (
            <small>AI가 첫 메시지를 요약해 대화 이름을 정합니다.</small>
          )}
          <label>
            열기 방식
            <Dropdown name="surface" defaultValue={s.surface ?? ''}>
              <option value="">설정 따르기</option>
              <option value="chat">채팅으로 열기</option>
              <option value="terminal">터미널로 열기</option>
            </Dropdown>
          </label>
        </>
      )
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const name = field(data, 'name')
    const group = field(data, 'group') || null
    const instructions = field(data, 'instructions')
    const packs = data.getAll('packs').map(String)
    const icon = readIcon(data, s.kind === 'project')
    let command: Command
    switch (s.kind) {
      case 'rename':
        command = { type: 'project.renameChat', id: s.thread.id, name }
        break
      case 'staff': {
        const role = field(data, 'role')
        command = s.staff
          ? { ...selection, type: 'staff.edit', id: s.staff.id, name, role, icon }
          : s.offer
            ? {
                type: 'offer.accept',
                id: s.offer.id,
                edit: { ...selection, name, role, icon, project: field(data, 'project') || null },
              }
            : { ...selection, type: 'staff.add', name, role, icon, project: field(data, 'project') || null }
        break
      }
      case 'project':
        command = s.project
          ? { type: 'project.edit', id: name, instructions, group, packs, icon }
          : { type: 'project.add', id: name, instructions, folder: field(data, 'folder'), group, packs, icon }
        break
      case 'group':
        command = { type: s.group ? 'group.edit' : 'group.add', id: name, instructions, parent: group }
        break
      case 'pack':
        command = { type: 'pack.save', id: name, instructions }
        break
      case 'session':
        command = s.project
          ? { type: 'project.session', name: name || undefined, project: s.project }
          : { type: 'session.add', name: name || undefined, project: field(data, 'project') || null }
        break
      default:
        return
    }
    if (s.kind === 'project' && s.project) {
      const folder = field(data, 'folder')
      // Relocate first: a refused path leaves the other edits unapplied.
      if (
        folder !== s.project.folder &&
        !(await execute({ type: 'project.relocate', id: s.project.id, folder }))
      )
        return
    }
    const id = await execute(command)
    if (!id) return
    const surface = surfaceValue(field(data, 'surface'))
    if (s.kind === 'session') {
      const project = state.projects.find((p) => p.id === (s.project || field(data, 'project')))
      openAs(id, surface ?? newAgentSurface(state.policy, project?.policy))
    }
    if (s.kind === 'staff' && s.inviteToRoom) edit({ kind: 'room', initial: [s.inviteToRoom, id] })
    else if (s.kind === 'session' || s.kind === 'staff') go('thread', id)
    else if (s.kind === 'project' && s.project) edit(null)
    else if (s.kind === 'project' || s.kind === 'group') go(s.kind, id)
    else edit(null)
  }
  return (
    <Dialog title={title}>
      <form
        onSubmit={submit}
        onInput={(e) => {
          if (
            s.kind === 'staff' &&
            !s.staff &&
            e.target instanceof HTMLInputElement &&
            e.target.name === 'name'
          )
            setBotName(e.target.value)
        }}
      >
        {fields}
        <Save label={save} />
      </form>
    </Dialog>
  )
}

function AutomationForm({ sheet: s }: { sheet: Extract<Sheet, { kind: 'automation' }> }) {
  const { state, go, execute, edit } = useOrbit()
  const employees = state.threads.filter((t) => t.kind === 'staff' && !t.archived)
  const a = s.automation
  const when = a?.schedule
  const [kind, set] = useState<Schedule['kind']>(when?.kind ?? 'weekdays')
  const [approval, ask] = useState(a ? !!a.approval : true)
  const [owner, pick] = useState(a?.thread ?? s.thread ?? employees[0]?.id)
  const selected = employees.find((t) => t.id === owner)
  const required = state.policy?.requireApproval || (selected && forThread(state, selected).approve)
  const time =
    when && when.kind !== 'cron' && when.kind !== 'once' && when.kind !== 'manual' ? when.at : '09:00'
  const date = when?.kind === 'once' ? new Date(when.at + 32400000).toISOString().slice(0, 16) : ''
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const at = field(data, 'at')
    const schedule: Schedule =
      kind === 'cron'
        ? { kind, expression: field(data, 'expression'), graceMinutes: Number(data.get('grace')) }
        : kind === 'manual'
          ? { kind }
          : kind === 'once'
            ? { kind, at: Date.parse(at + ':00+09:00') }
            : kind === 'weekly'
              ? { kind, at, day: Number(data.get('day')) }
              : { kind, at }
    const id = await execute({
      type: 'automation.save',
      id: a?.id,
      name: field(data, 'name'),
      thread: field(data, 'thread'),
      prompt: field(data, 'prompt'),
      schedule: {
        ...schedule,
        ...(field(data, 'checkSeconds') ? { checkSeconds: Number(data.get('checkSeconds')) } : {}),
        ...(data.has('freshSession') ? { freshSession: true } : {}),
      },
      approval,
    })
    if (id) go('automation')
  }
  return (
    <Dialog title={a ? '자동화 수정' : '자동화 만들기'}>
      {!employees.length ? (
        <>
          <p>자동화를 담당할 봇을 먼저 추가하세요.</p>
          <button className="primary" onClick={() => edit({ kind: 'staff' })}>
            <Plus />봇 추가
          </button>
        </>
      ) : (
        <form onSubmit={submit}>
          <Name label="업무 이름" value={a?.name} placeholder="예: 일일 업무 보고" />
          <label>
            담당 봇
            <Dropdown name="thread" required value={owner} onChange={(e) => pick(e.target.value)}>
              {employees.map((t) => (
                <option value={t.id} key={t.id}>
                  {t.name}
                  {t.paused ? ' · 일시 정지' : ''}
                </option>
              ))}
            </Dropdown>
          </label>
          <label>
            업무 지시
            <textarea
              rows={4}
              name="prompt"
              required
              maxLength={12000}
              defaultValue={a?.prompt}
              placeholder="기존 대화에 보낼 요청을 적어 주세요."
            />
          </label>
          <fieldset>
            <legend>실행 일정 · 한국 시간</legend>
            <div className="controls">
              <Dropdown
                aria-label="반복"
                value={kind}
                onChange={(e) => set(e.target.value as Schedule['kind'])}
              >
                <option value="daily">매일</option>
                <option value="weekdays">평일</option>
                <option value="weekly">매주</option>
                <option value="cron">Cron · KST</option>
                <option value="once">한 번</option>
                <option value="manual">수동</option>
              </Dropdown>
              {kind === 'weekly' && (
                <Dropdown name="day" aria-label="요일" defaultValue={when?.kind === 'weekly' ? when.day : 1}>
                  {dayNames.map((n, i) => (
                    <option key={n} value={i}>
                      {n}
                    </option>
                  ))}
                </Dropdown>
              )}
              {kind === 'cron' && (
                <>
                  <label>
                    Cron
                    <input
                      name="expression"
                      required
                      maxLength={128}
                      placeholder="*/15 9-18 * * 1-5"
                      defaultValue={when?.kind === 'cron' ? when.expression : ''}
                      onInput={(e) =>
                        e.currentTarget.setCustomValidity(
                          weeklyClock(e.currentTarget.value) ? '' : 'Cron: */15 9-18 * * 1-5',
                        )
                      }
                    />
                  </label>
                  <label>
                    지연 허용 시간(분)
                    <input
                      name="grace"
                      type="number"
                      required
                      min={1}
                      max={10080}
                      defaultValue={when?.kind === 'cron' ? when.graceMinutes : 720}
                    />
                  </label>
                </>
              )}
              {kind !== 'manual' &&
                kind !== 'cron' &&
                (kind === 'once' ? (
                  <input
                    key="date"
                    required
                    name="at"
                    type="datetime-local"
                    aria-label="날짜와 시간"
                    defaultValue={date}
                  />
                ) : (
                  <input
                    key="time"
                    required
                    type="time"
                    aria-label="실행 시각"
                    name="at"
                    defaultValue={time}
                  />
                ))}
            </div>
          </fieldset>
          <label>
            호스트 사전 검사 제한 시간(초)
            <input
              name="checkSeconds"
              type="number"
              min={1}
              max={120}
              defaultValue={when?.checkSeconds}
              placeholder="1–120"
            />
          </label>
          <small>호스트에 검사를 등록한 경우에만 입력하세요.</small>
          <label className="check">
            <input type="checkbox" name="freshSession" defaultChecked={when?.freshSession} />
            매번 이전 대화 없이 실행
          </label>
          <label className="check">
            <input type="checkbox" checked={approval} onChange={(e) => ask(e.target.checked)} />
            실행 전 받은함에서 승인받기
          </label>
          {required ? (
            <small>상위 설정에 따라 항상 승인이 필요합니다.</small>
          ) : (
            !approval && <small>담당 봇에게 승인 없이 바로 요청을 보냅니다.</small>
          )}
          {a && (
            <small>저장하면 이 자동화의 대기 중인 요청이 취소됩니다. 이미 시작한 작업은 계속됩니다.</small>
          )}
          <Save label={a ? '변경 저장' : '자동화 만들기'} />
          {a && (
            <button
              type="button"
              onClick={async () => {
                if (
                  (await askConfirm(
                    a.name + ' 자동화를 보관할까요? 대기 중인 요청을 취소하고 기존 기록은 보존합니다.',
                  )) &&
                  (await execute({ type: 'automation.archive', id: a.id, archived: true }))
                )
                  edit(null)
              }}
            >
              자동화 보관
            </button>
          )}
        </form>
      )}
    </Dialog>
  )
}
