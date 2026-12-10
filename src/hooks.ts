import type { CollectionBeforeDeleteHook, CollectionBeforeOperationHook, CollectionAfterOperationHook } from 'payload'
import { Forbidden } from 'payload'
import type { ResolvedOptions } from './options.js'
import { userSessionsWhere } from './session.js'

/**
 * Revoke every active mobile session of a user, except `exceptSid` (the session making the change).
 */
async function revokeAllExcept(req: any, opts: ResolvedOptions, collectionSlug: string, userId: string | number, exceptSid: string | undefined) {
  const and: any[] = [userSessionsWhere(collectionSlug, userId), { revokedAt: { exists: false } }]
  if (exceptSid) and.push({ id: { not_equals: exceptSid } })
  await req.payload.update({
    collection: opts.sessionsSlug as never,
    where: { and } as never,
    data: { revokedAt: new Date(opts.now()).toISOString(), revokedReason: 'password-change' } as never,
    overrideAccess: true,
    depth: 0,
    req,
  })
}

/**
 * afterOperation covers both paths that set a password:
 *  - 'update' (REST/Local API update with `password` in data)
 *  - 'resetPassword' (forgot-password flow; it writes through db.updateOne and skips afterChange)
 */
export function buildPasswordChangeHook(collectionSlug: string, opts: ResolvedOptions): CollectionAfterOperationHook {
  return async ({ args, operation, result, req }) => {
    if (!opts.revokeOnPasswordChange) return result
    const r = result as any
    if (operation === 'resetPassword') {
      const id = r?.user?.id
      if (id !== undefined) await revokeAllExcept(req, opts, collectionSlug, id, undefined)
    } else if (operation === 'update' || operation === 'updateByID') {
      const data = (args as any)?.data
      if (data && typeof data.password === 'string' && data.password.length > 0) {
        const docs: any[] = Array.isArray(r?.docs) ? r.docs : r?.id !== undefined ? [r] : []
        const caller = req.user as Record<string, any> | null
        for (const d of docs) {
          const mine = caller && caller._strategy === 'mobile-jwt' && caller.collection === collectionSlug && String(caller.id) === String(d.id)
          await revokeAllExcept(req, opts, collectionSlug, d.id, mine ? String(caller._sid) : undefined)
        }
      }
    }
    return result
  }
}

/** beforeDelete, not afterDelete: the DB cascades the sessions' relationship rows away with the user, which would orphan them. */
export function buildUserDeleteHook(collectionSlug: string, opts: ResolvedOptions): CollectionBeforeDeleteHook {
  return async ({ id, req }) => {
    await req.payload.delete({
      collection: opts.sessionsSlug as never,
      where: userSessionsWhere(collectionSlug, id) as never,
      overrideAccess: true,
      req,
    })
  }
}

/**
 * Payload's own POST /api/{collection}/refresh-token accepts any authenticated user. A mobile token must not be
 * exchanged there for a Payload JWT: that token would not belong to the mobile session, so revoking the session
 * would not end it. (With auth.useSessions: false the exchange succeeded; with sessions on it crashed with a 500.)
 */
export function buildBlockStockRefreshHook(): CollectionBeforeOperationHook {
  return ({ args, operation, req }) => {
    if (operation === 'refresh' && (req?.user as Record<string, unknown> | null | undefined)?._strategy === 'mobile-jwt') {
      throw new Forbidden(req.t)
    }
    return args
  }
}
