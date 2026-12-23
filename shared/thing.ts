import { z } from 'zod'
export const name = z
  .string()
  .trim()
  .min(1)
  .max(72)
  .regex(/^[^\p{Cc}]+$/u)

export const appKey = z.string().regex(/^[a-z][a-z0-9-]{0,47}$/)
export const actionFields = { id: appKey, name }
// Stored identities are stable across views and launches. App and action resolve the kind.
export type ThingRef = {
  id: string
  project: string
  name: string
  app: string
  action: string
  revision: string
}
export type ThingItems = Record<string, z.util.JSONType>[]
