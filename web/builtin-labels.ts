import { mainRole } from '../plugins/bots/offers.ts'
import type { Thread } from '../shared/model.ts'
import { text } from './locale.ts'

// The server keeps stable home IDs and default bot metadata across clients.
// Never translate names, roles or prompts supplied by users.
export const homeLabel = (id: string, home?: string) => (id === home && id === '홈' ? text(id) : id)
export const botLabel = (t: Thread) => (t.main && t.name === '오빗' ? text(t.name) : t.name)
export const botRole = (t: Thread) => (t.main && t.role === mainRole ? text(mainRole) : t.role)
