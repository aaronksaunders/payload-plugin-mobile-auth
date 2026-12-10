import type { Endpoint, PayloadRequest } from 'payload'
import type { ResolvedOptions } from '../options.js'
import { genericUnauthorized } from '../errors.js'
import { decryptRefreshToken } from '../crypto/refreshToken.js'
import { rateLimited } from '../rateLimit.js'
import { findSession, getKeys, revokeSession, sessionMatchesToken, sessionUserId, userSessionsWhere } from '../session.js'

/** The caller, if (and only if) authenticated by mobile-jwt as a user of this collection. */
export function mobileCaller(req: PayloadRequest, collectionSlug: string): { userId: string | number; sid: string } | null {
  const u = req.user as Record<string, any> | null
  if (!u || u._strategy !== 'mobile-jwt' || u.collection !== collectionSlug || !u._sid) return null
  return { userId: u.id, sid: String(u._sid) }
}

const notFound = () => Response.json({ errors: [{ message: 'Not found' }] }, { status: 404 })

export function buildLogoutEndpoint(collectionSlug: string, opts: ResolvedOptions): Endpoint {
  return {
    path: `${opts.basePath}/logout`,
    method: 'post',
    handler: async (req) => {
      const { payload } = req
      const all = new URL(req.url ?? 'http://x/').searchParams.get('allSessions') === 'true'
      const caller = mobileCaller(req, collectionSlug)
      let body: any
      try {
        body = await req.json!()
      } catch {
        body = undefined
      }
      const hasRefresh = body?.refreshToken !== undefined && body?.refreshToken !== null
      const tp = hasRefresh ? decryptRefreshToken(getKeys(payload, opts).refresh, body.refreshToken) : null
      // Authenticated callers get their own bucket; only anonymous/invalid requests share the IP key.
      const limitKey = caller ? `logout:sid:${caller.sid}` : tp ? `sid:${tp.sid}` : undefined
      const limited = await rateLimited(req, opts, 'logout', limitKey)
      if (limited) return limited
      if (hasRefresh && !tp) return genericUnauthorized()
      if (all && !caller) return genericUnauthorized() // needs an identity
      if (!caller && !tp) return genericUnauthorized()
      const now = opts.now()

      if (all && caller) {
        await payload.update({
          collection: opts.sessionsSlug as never,
          where: { and: [userSessionsWhere(collectionSlug, caller.userId), { revokedAt: { exists: false } }] } as never,
          data: { revokedAt: new Date(now).toISOString(), revokedReason: 'logout' } as never,
          overrideAccess: true,
          depth: 0,
        })
      }
      const sids = new Set<string>()
      if (caller) sids.add(caller.sid)
      for (const sid of sids) {
        const s = await findSession(payload, opts.sessionsSlug, sid)
        if (!s || s.revokedAt) continue
        const owner = sessionUserId(s)
        if (owner.collection && owner.collection !== collectionSlug) continue
        await revokeSession(payload, opts.sessionsSlug, sid, 'logout', now)
      }
      if (tp && !sids.has(tp.sid)) {
        const s = await findSession(payload, opts.sessionsSlug, tp.sid)
        // refresh token must be bound to this exact row; otherwise do nothing (the row is someone else's)
        const bound = Boolean(s) && tp.c === collectionSlug && sessionMatchesToken(s!, tp)
        if (!bound && !caller) return genericUnauthorized()
        if (bound && !s!.revokedAt) await revokeSession(payload, opts.sessionsSlug, tp.sid, 'logout', now)
      }
      return Response.json({ message: 'Logged out' })
    },
  }
}

export function buildListSessionsEndpoint(collectionSlug: string, opts: ResolvedOptions): Endpoint {
  return {
    path: `${opts.basePath}/sessions`,
    method: 'get',
    handler: async (req) => {
      const caller = mobileCaller(req, collectionSlug)
      if (!caller) return genericUnauthorized()
      const res = await req.payload.find({
        collection: opts.sessionsSlug as never,
        where: {
          and: [
            userSessionsWhere(collectionSlug, caller.userId),
            { revokedAt: { exists: false } },
            { expiresAt: { greater_than: new Date(opts.now()).toISOString() } },
          ],
        } as never,
        sort: '-refreshedAt',
        limit: 100,
        depth: 0,
        pagination: false,
        overrideAccess: true,
      })
      // Explicit allow-list of fields: nothing token-like can leak, whatever fields get added later.
      const sessions = (res.docs as any[]).map((d) => ({
        id: d.id,
        label: d.label ?? null,
        platform: d.platform ?? null,
        deviceModel: d.deviceModel ?? null,
        osVersion: d.osVersion ?? null,
        appVersion: d.appVersion ?? null,
        createdAt: d.createdAt,
        refreshedAt: d.refreshedAt,
        expiresAt: d.expiresAt,
        current: String(d.id) === caller.sid,
      }))
      return Response.json({ sessions })
    },
  }
}

export function buildRevokeSessionEndpoint(collectionSlug: string, opts: ResolvedOptions): Endpoint {
  return {
    path: `${opts.basePath}/sessions/:id`,
    method: 'delete',
    handler: async (req) => {
      const caller = mobileCaller(req, collectionSlug)
      if (!caller) return genericUnauthorized()
      const id = req.routeParams?.id as string | undefined
      if (!id) return notFound()
      const s = await findSession(req.payload, opts.sessionsSlug, id)
      // Same 404 for unknown ids and for other users' sessions: no way to probe which ids exist.
      if (!s) return notFound()
      const owner = sessionUserId(s)
      if (String(owner.id) !== String(caller.userId) || (owner.collection && owner.collection !== collectionSlug)) return notFound()
      if (!s.revokedAt) await revokeSession(req.payload, opts.sessionsSlug, s.id, 'user', opts.now())
      return Response.json({ message: 'Session revoked' })
    },
  }
}
