import type { Payload, PayloadRequest } from 'payload'
import { timingSafeEqual } from 'node:crypto'
import { commitTransaction, initTransaction, killTransaction } from 'payload'
import type { SessionState } from './refreshDecision.js'
import type { ResolvedOptions } from './options.js'
import { deriveKeys, resolveSecret, type MobileKeys } from './crypto/keys.js'
import { bindingDigest } from './crypto/accessToken.js'

export type SessionDoc = {
  id: string | number
  user: { relationTo: string; value: string | number | { id: string | number } } | string | number
  refreshCount: number
  refreshedAt: string
  expiresAt: string
  revokedAt?: string | null
  revokedReason?: string | null
  bindingId?: string | null
}

export function getKeys(payload: Payload, opts: ResolvedOptions): MobileKeys {
  return deriveKeys(resolveSecret(opts.secret, payload.config.secret))
}

export function toState(doc: SessionDoc): SessionState {
  return {
    refreshCount: doc.refreshCount,
    refreshedAt: new Date(doc.refreshedAt).getTime(),
    expiresAt: new Date(doc.expiresAt).getTime(),
    revokedAt: doc.revokedAt ? new Date(doc.revokedAt).getTime() : null,
  }
}

export function sessionUserId(doc: SessionDoc): { collection?: string; id: string | number } {
  const u = doc.user
  if (u && typeof u === 'object' && 'value' in u) {
    const v = u.value
    return { collection: u.relationTo, id: typeof v === 'object' ? v.id : v }
  }
  return { id: u as string | number }
}

export async function findSession(payload: Payload, slug: string, sid: string | number, req?: Partial<PayloadRequest>): Promise<SessionDoc | null> {
  try {
    return (await payload.findByID({ collection: slug as never, id: sid, depth: 0, overrideAccess: true, req: req as PayloadRequest })) as unknown as SessionDoc
  } catch {
    return null
  }
}

export async function revokeSession(payload: Payload, slug: string, sid: string | number, reason: string, nowMs: number, req?: Partial<PayloadRequest>) {
  await payload.update({
    collection: slug as never,
    id: sid,
    data: { revokedAt: new Date(nowMs).toISOString(), revokedReason: reason } as never,
    overrideAccess: true,
    depth: 0,
    req: req as PayloadRequest,
  })
}

/** In-process per-key async mutex. Serializes refreshes of one session on single-process deployments. */
const chains = new Map<string, Promise<unknown>>()
export async function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = chains.get(key) ?? Promise.resolve()
  let release!: () => void
  const next = new Promise<void>((r) => (release = r))
  const tail = prev.then(() => next)
  chains.set(key, tail)
  await prev.catch(() => undefined)
  try {
    return await fn()
  } finally {
    release()
    if (chains.get(key) === tail) chains.delete(key)
  }
}

/**
 * Runs fn inside a DB transaction when the adapter provides one (Postgres/Mongo, or SQLite with
 * `transactionOptions`). The default SQLite adapter returns null from beginTransaction: then fn runs without one.
 */
export async function withTransaction<T>(payload: Payload, fn: (req: Partial<PayloadRequest>) => Promise<T>): Promise<{ result: T; transactional: boolean }> {
  const txReq = { payload } as unknown as PayloadRequest
  let transactional = false
  try {
    transactional = await initTransaction(txReq)
  } catch {
    transactional = false
  }
  try {
    const result = await fn(txReq)
    if (transactional) await commitTransaction(txReq)
    return { result, transactional: Boolean(txReq.transactionID) }
  } catch (e) {
    if (transactional) await killTransaction(txReq)
    throw e
  }
}

/** `where` clause matching the sessions of one user (the `user` field is polymorphic). */
export function userSessionsWhere(collectionSlug: string, userId: string | number) {
  return { user: { equals: { relationTo: collectionSlug, value: userId } } }
}

/**
 * True only when the session row is the one the refresh token was issued for: same bindingId (constant-time),
 * same user, same collection. Rows without a bindingId never match.
 */
export function sessionMatchesToken(doc: SessionDoc, tp: { b: string; u: string; c: string }): boolean {
  if (typeof doc.bindingId !== 'string' || !doc.bindingId) return false
  const a = Buffer.from(doc.bindingId, 'utf8')
  const b = Buffer.from(tp.b, 'utf8')
  const bindingOk = a.length === b.length && timingSafeEqual(a, b)
  const owner = sessionUserId(doc)
  return bindingOk && String(owner.id) === tp.u && owner.collection === tp.c
}

/** True only when the access token's `bnd` claim was issued for this exact session row. Constant-time. */
export function sessionMatchesAccessToken(doc: SessionDoc, bnd: string): boolean {
  if (typeof doc.bindingId !== 'string' || !doc.bindingId) return false
  const a = Buffer.from(bindingDigest(doc.bindingId), 'utf8')
  const b = Buffer.from(bnd, 'utf8')
  return a.length === b.length && timingSafeEqual(a, b)
}

/**
 * The user document as that user may read it: the collection's read access and field-level read access are
 * applied, as on any REST read with their token. Used for the `user` in login and refresh responses.
 * If the rules do not let users read their own document, only id, email and collection are returned.
 */
export async function userForResponse(payload: Payload, collectionSlug: string, user: Record<string, any>): Promise<Record<string, unknown>> {
  const minimal = { id: user.id, email: user.email, collection: collectionSlug }
  try {
    const doc: any = await payload.findByID({
      collection: collectionSlug as never,
      id: user.id,
      depth: 0,
      overrideAccess: false,
      user: { ...user, collection: collectionSlug, _strategy: 'mobile-jwt' },
    } as never)
    if (!doc) return minimal
    const out = { ...doc }
    delete out.sessions // Payload's own session ids are not for the client
    delete out._strategy
    return { ...out, collection: collectionSlug }
  } catch {
    return minimal
  }
}
