import type { AuthInteraction } from '@earendil-works/pi-ai'

const verification = {
  'openai-codex': 'https://auth.openai.com/codex/device',
  'github-copilot': 'https://github.com/login/device',
}
export type LoginProvider = keyof typeof verification
export const loginProvider = (id: string): id is LoginProvider => Object.hasOwn(verification, id)

export function deviceInteraction(
  provider: LoginProvider,
  signal: AbortSignal,
  publish: (challenge: { code: string; url: string }) => void,
): AuthInteraction {
  return {
    signal,
    async prompt(question) {
      signal.throwIfAborted()
      if (
        provider === 'openai-codex' &&
        question.type === 'select' &&
        question.options.some((o) => o.id === 'device_code')
      )
        return 'device_code'
      if (provider === 'github-copilot' && question.type === 'text') return ''
      throw Error('Unsupported login prompt')
    },
    notify(event) {
      if (signal.aborted || event.type !== 'device_code') return
      if (event.verificationUri !== verification[provider] || !/^[a-z0-9-]{4,32}$/i.test(event.userCode))
        throw Error('Unexpected device code challenge')
      publish({ code: event.userCode, url: verification[provider] })
    },
  }
}

export async function piLoginRuntime() {
  const { ModelRuntime } = await import('@earendil-works/pi-coding-agent')
  return ModelRuntime.create({ modelsPath: null, allowModelNetwork: false })
}
