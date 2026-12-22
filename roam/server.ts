// Only served on Roam's private, owner-local command socket. No browser may
// address a Roam session directly or select which command to run.
import {
  contribute,
  defineFacet,
  obj,
  oneOf,
  opt,
  sessionOf,
  SessionId,
  str,
  type Static,
  TypedPath,
} from '@earendil-works/pi-roam/v1'
import { Project } from '@earendil-works/pi-roam/v1/coding'
import {
  checkValue,
  makeWorkspace,
  People,
  ServerCommands,
  ServerRuntime,
  Things,
} from '@earendil-works/pi-roam/v1/server'
import { SessionControl, SessionWorkspace } from '@earendil-works/pi-roam/v1/sessions'

import { orbitPlugin as orbit } from './plugin.ts'
const Command = obj({
  action: oneOf('ping', 'open', 'send', 'read', 'stop'),
  folder: opt(TypedPath),
  name: opt(str({ min: 1, max: 120 })),
  session: opt(SessionId),
  requestId: opt(str({ min: 1, max: 90 })),
  text: opt(str({ min: 1, max: 100000 })),
})

export default defineFacet((host) => {
  contribute(host, orbit.id('control'), (self) => {
    const runtime = self.registry(ServerRuntime)
    self.contribute(ServerCommands, {
      name: 'orbit',
      async run(context, args) {
        const error = checkValue(Command, args)
        if (error !== undefined) throw new Error(error)
        const { action, folder, name, session, requestId, text } = args as Static<typeof Command>
        if (action === 'ping') return 'orbit-v1'
        return runtime.value.host.root(async (root) => {
          if (action === 'open') {
            if (!folder || !name) throw new Error('Missing workspace')
            const people = await root.get(People, {})
            const by = { kind: 'person', person: (await people.owner({}, root)).person } as const
            const things = await root.get(Things, {})
            const pi = await things.pi({}, root)
            const place = await makeWorkspace(
              things,
              Project,
              {
                workspace: pi,
                name,
                input: { folder },
                by,
              },
              root,
            )
            const created = await makeWorkspace(
              things,
              SessionWorkspace,
              {
                workspace: place.workspace,
                name,
                input: { shared: false, nameFromFirstMessage: false },
                by,
              },
              root,
            )
            return sessionOf(created.workspace)
          }
          if (!session) throw new Error('Missing session')
          const control = await root.get(SessionControl, { session })
          if (action === 'send') {
            if (!requestId || !text) throw new Error('Missing input')
            await control.send(
              {
                text,
                requestId,
                author: { kind: 'plugin', plugin: orbit.name, name: 'orbit/' + requestId },
              },
              root,
            )
            return 'submitted'
          }
          if (action === 'stop') return (await control.stop({}, root)).stopped
          const { answers, state } = await control.answer({ entries: 100 }, root)
          return {
            state,
            answers: answers.flatMap(({ author, text }) =>
              author?.kind === 'plugin' && author.plugin === orbit.name
                ? [{ requestId: author.name.slice(6), text }]
                : [],
            ),
          }
        }, context)
      },
    })
  })
})
