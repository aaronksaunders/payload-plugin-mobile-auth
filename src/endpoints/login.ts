import type { Endpoint, Payload } from 'payload'
import { decodeJwt } from 'jose'
import type { ResolvedOptions } from '../options.js'
import { bindingDigest, signAccessToken } from '../crypto/accessToken.js'
import { encryptRefreshToken } from '../crypto/refreshToken.js'
import { genericUnauthorized } from '../errors.js'
import { hasClientIp, rateLimited } from '../rateLimit.js'
import { randomBytes } from 'node:crypto'
import { getKeys, userForResponse } from '../session.js'

/**
 * payload.login with useSessions (default) pushes a session {id: sid} into user.sessions and returns a JWT
 * carrying that sid. The plugin discards that JWT, so the entry would sit there until the next login prunes it
 * after tokenExpiration. Remove it right away. Best effort: a failure here must never fail the login.
 */
export async function dropPayloadSession(payload: Payload, collectionSlug: string, userId: string | number, payloadToken: unknown): Promise<void> {
  try {
    if (typeof payloadToken !== 'string') return
    const sid = decodeJwt(payloadToken).sid
    if (typeof sid !== 'string') return
    const fresh: any = await payload.findByID({ collection: collectionSlug as never, id: userId, depth: 0, overrideAccess: true, showHiddenFields: true } as never)
    const sessions: any[] = Array.isArray(fresh?.sessions) ? fresh.sessions : []
    if (!sessions.some((s) => s.id === sid)) return
    await payload.db.updateOne({
      id: userId,
      collection: collectionSlug,
      data: { sessions: sessions.filter((s) => s.id !== sid) },
      returning: false,
    } as never)
  } catch (err) {
    payload.logger?.warn?.(`[payload-plugin-mobile-auth] could not remove the unused Payload session: ${(err as Error)?.message}`)
  }
}

export function buildLoginEndpoint(collectionSlug: string, opts: ResolvedOptions): Endpoint {
  return {
    path: `${opts.basePath}/login`,
    method: 'post',
    handler: async (req) => {
      const { payload } = req
      let body: any
      let badBody = false
      try {
        body = await req.json!()
      } catch {
        badBody = true
      }
      // No trustworthy client IP: key by email so one attacker cannot lock every user out via a shared bucket.
      let key: string | undefined
      if (opts.rateLimit && !hasClientIp(req, opts.rateLimit.trustProxy)) {
        const e = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
        key = e ? `email:${e}` : undefined
      }
      const limited = await rateLimited(req, opts, 'login', key)
      if (limited) return limited
      if (badBody) return genericUnauthorized()
      const { email, password, device } = body ?? {}
      if (typeof email !== 'string' || typeof password !== 'string') return genericUnauthorized()

      let result: any
      try {
        // Local API login: lockout (maxLoginAttempts/lockTime) applies. Payload's own token is discarded.
        result = await payload.login({ collection: collectionSlug as never, data: { email, password } as never, depth: 0 })
      } catch (err: any) {
        if (err?.name === 'LockedAuth') {
          return Response.json({ errors: [{ message: err.message }] }, { status: 401 })
        }
        return genericUnauthorized()
      }

      await dropPayloadSession(payload, collectionSlug, result.user.id, result.token)

      const now = opts.now()
      const d = device && typeof device === 'object' ? device : {}
      const str = (v: unknown) => (typeof v === 'string' ? v.slice(0, 200) : undefined)
      const bindingId = randomBytes(16).toString('hex')
      const session: any = await payload.create({
        collection: opts.sessionsSlug as never,
        overrideAccess: true,
        depth: 0,
        data: {
          user: { relationTo: collectionSlug, value: result.user.id },
          refreshCount: 0,
          bindingId,
          refreshedAt: new Date(now).toISOString(),
          expiresAt: new Date(now + opts.refreshTokenExpiration * 1000).toISOString(),
          label: str(d.label),
          platform: str(d.platform),
          deviceModel: str(d.deviceModel),
          osVersion: str(d.osVersion),
          appVersion: str(d.appVersion),
        } as never,
      })

      const keys = getKeys(payload, opts)
      const { token, exp } = await signAccessToken(
        keys.access,
        { sub: String(result.user.id), col: collectionSlug, sid: String(session.id), bnd: bindingDigest(bindingId) },
        { issuer: opts.issuer, nowMs: now, ttlSeconds: opts.accessTokenExpiration },
      )
      const refreshToken = encryptRefreshToken(keys.refresh, { sid: String(session.id), refreshCount: 0, b: bindingId, u: String(result.user.id), c: collectionSlug })
      // payload.login runs with overrideAccess: read the user again with their own access rules applied.
      const user = await userForResponse(payload, collectionSlug, result.user)
      return Response.json({ user, token, exp, refreshToken })
    },
  }
}
