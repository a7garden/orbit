import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Mic, MicOff, LoaderCircle } from 'lucide-react'
import { locale } from '../../web/locale.ts'
import { Icon } from '../../web/ui.tsx'

// Do not fall back to a network recognizer or install a language pack.
interface Speech {
  processLocally: boolean
  lang: string
  onstart: () => void
  onresult: (event: {
    resultIndex: number
    results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }>
  }) => void
  onerror: (event: { error: string }) => void
  onend: () => void
  start(): void
  abort(): void
  stop(): void
}
interface Service {
  new (): Speech
  available?: (options: { langs: string[]; processLocally: true }) => Promise<string>
}
const platform = globalThis as { SpeechRecognition?: Service; webkitSpeechRecognition?: Service }
const Recognizer = platform.SpeechRecognition ?? platform.webkitSpeechRecognition
const lang = { ko: 'ko-KR', en: 'en-US', ja: 'ja-JP', 'zh-CN': 'zh-CN', 'zh-TW': 'zh-TW' }[locale]

export type VoicePhase = 'idle' | 'starting' | 'listening' | 'stopping'
export function Dictation(props: {
  append: (value: string) => void
  notice: (value: string) => void
  onPhase: (phase: VoicePhase) => void
  button: React.RefObject<HTMLButtonElement | null>
}) {
  const [phase, set] = useState<VoicePhase>('idle')
  const { onPhase } = props
  useLayoutEffect(() => {
    onPhase(phase)
  }, [phase, onPhase])
  useLayoutEffect(() => () => onPhase('idle'), [onPhase])
  const pending = useRef<Speech | null>(null)
  const latest = useRef(props)
  useLayoutEffect(() => {
    latest.current = props
  })
  useEffect(() => {
    function cancel() {
      const previous = pending.current
      pending.current = null
      previous?.abort()
    }
    function visibility() {
      if (document.hidden) {
        cancel()
        set('idle')
      }
    }
    document.addEventListener('visibilitychange', visibility)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      cancel()
    }
  }, [])
  if (!Recognizer?.available || !('processLocally' in Recognizer.prototype) || !window.isSecureContext)
    return null
  async function toggle() {
    if (!Recognizer?.available) return
    if (pending.current) {
      if (phase === 'starting') {
        const speech = pending.current
        pending.current = null
        speech.abort()
        set('idle')
      } else {
        set('stopping')
        pending.current.stop()
      }
      return
    }
    set('starting')
    let speech: Speech | undefined
    try {
      speech = new Recognizer()
      pending.current = speech
      speech.lang = lang
      speech.processLocally = true
      const available = await Recognizer.available({ langs: [lang], processLocally: true })
      if (pending.current !== speech) return
      if (available !== 'available' || speech.processLocally !== true) throw Error()
      speech.onstart = () => {
        if (pending.current === speech) set('listening')
      }
      speech.onresult = (event) => {
        if (pending.current !== speech) return
        // Final results are retained across events; only append the changed suffix.
        const value = Array.from(event.results)
          .slice(event.resultIndex)
          .filter((r) => r.isFinal)
          .map((r) => r[0].transcript)
          .join(' ')
          .trim()
        if (value) latest.current.append(value)
      }
      speech.onerror = (e) => {
        if (pending.current === speech)
          latest.current.notice(
            e.error === 'not-allowed'
              ? '마이크 접근이 허용되지 않았습니다.'
              : '음성을 인식하지 못했습니다. 다시 시도하세요.',
          )
      }
      speech.onend = () => {
        if (pending.current === speech) {
          pending.current = null
          set('idle')
        }
      }
      speech.start()
    } catch {
      if (speech && speech !== pending.current) return
      pending.current = null
      set('idle')
      latest.current.notice('이 언어의 기기 내 음성 인식을 사용할 수 없습니다. 시스템 받아쓰기를 이용하세요.')
    }
  }
  const listening = phase === 'listening'
  return (
    <Icon
      label={
        phase === 'idle' ? '기기 내 음성 입력' : listening ? '음성 입력 중 · 마치기' : '음성 입력 준비 중'
      }
      ref={props.button}
      aria-pressed={listening}
      disabled={phase === 'stopping'}
      className="icon dictate"
      onClick={() => void toggle()}
    >
      {listening ? <MicOff /> : phase === 'idle' ? <Mic /> : <LoaderCircle className="spin" />}
    </Icon>
  )
}
