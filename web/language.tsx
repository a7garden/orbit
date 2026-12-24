import { useState } from 'react'
import { askConfirm } from './confirm.ts'
import { choice, languageKey, languages, resolveLanguage } from './locale.ts'
import { Dropdown } from './dropdown.tsx'

export function Language() {
  const [error, setError] = useState(false)
  async function change(next: string) {
    if (next === choice || (next !== 'auto' && !Object.hasOwn(languages, next))) return
    if (
      !(await askConfirm(
        '언어를 변경하면 이 창을 다시 불러옵니다. 저장하지 않은 입력과 터미널 연결이 사라질 수 있습니다.',
        '변경하고 새로고침',
      ))
    )
      return
    try {
      if (next === 'auto') localStorage.removeItem(languageKey)
      else localStorage.setItem(languageKey, next)
      location.reload()
    } catch {
      setError(true)
    }
  }
  return (
    <div>
      <Dropdown value={choice} aria-label="언어" onChange={(e) => void change(e.target.value)}>
        <option value="auto">시스템 설정 · {languages[resolveLanguage(null, navigator.language)]}</option>
        {Object.entries(languages).map(([code, name]) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
      </Dropdown>
      {error && <small role="alert">기기에 설정을 저장할 수 없습니다.</small>}
    </div>
  )
}
