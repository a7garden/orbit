import type { AccountUsage, PiCatalog, SessionUsage } from '../shared/pi.ts'

export type TurnOptions = {
  onSteerable?: () => void
  steerRequests?: string[]
  ask?: import('../shared/interaction.ts').Ask
  confirmTools?: boolean
  images?: import('../shared/message-images.ts').MessageImage[]
  imageStart?: number
  thinking?: import('../shared/pi.ts').Thinking | null
}

export interface AgentRuntime {
  setIdleSeconds?(seconds: number): void
  catalog?(refresh?: boolean): Promise<PiCatalog>
  title?(model: string, prompt: string): Promise<string>
  activity?(id: string): import('../shared/model.ts').ToolSummary | undefined
  progress?(id: string, incremental?: boolean): ReadableStream<Uint8Array> | undefined
  open(name: string, folder: string): Promise<string>
  send(
    session: string,
    requestId: string,
    text: string,
    folder: string,
    model?: string | null,
    discussion?: boolean,
    attempt?: number,
    recover?: boolean,
    tools?: import('../shared/model.ts').CodingTool[],
    pages?: import('./page-bridge.ts').PageBridge,
    options?: TurnOptions,
  ): Promise<void>
  read(session: string): Promise<{
    state: 'working' | 'idle'
    failure?: string
    directions?: import('../shared/model.ts').DirectionResult[]
    answers: { requestId: string; text: string }[]
    stats?: SessionUsage
    quota?: AccountUsage
    reset?: number
  }>
  canSteer?(id: string): boolean
  // true = admitted, false = refused before admission, undefined = acknowledgement lost.
  steer?(id: string, request: string, prompt: string): Promise<boolean | undefined>
  stop(session: string): Promise<boolean>
  relocate?(sessions: readonly string[], folder: string): void
}
