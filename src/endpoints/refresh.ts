import type { Endpoint, Payload } from 'payload'
import type { ResolvedOptions } from '../options.js'
import { signAccessToken } from '../crypto/accessToken.js'
import { decryptRefreshToken, encryptRefreshToken, type RefreshPayload } from '../crypto/refreshToken.js'
import { genericUnauthorized } from '../errors.js'
import { rateLimited } from '../rateLimit.js'
import { decideRefresh } from '../refreshDecision.js'
import { findSession, getKeys, revokeSession, sessionMatchesToken, sessionUserId, toState, withLock, withTransaction } from '../session.js'

type Outcome = { kind: 'ok'; userId: string | number; count: number; mode: 'rotate' | 'grace' } | { kind: 'fail' }

/**
 * Core refresh transition. Exported so tests / property models can drive it directly.
 * Guards, in order: per-session in-process lock, DB transaction when the adapter has one,
 * and a conditional update on refreshCount so a double rotation cannot commit.
 */
export async function redeemRefresh(
  payload: Payload,
  opts: ResolvedOptions,
  collectionSlug: string,
  tokenPayload: RefreshPayload,
): Promise<Outcome> {
  const slug = opts.sessionsSlug
  return withLock(`${slug}:${tokenPayload.sid}`, async () => {
    const { result } = await withTransaction(payload, async (txReq) => {
      const now = opts.now()
      const session = await findSession(payload, slug, tokenPayload.sid, txReq)
      // The row must be the one this token was issued for (ids can be reused). Not ours: refuse, never revoke.
      if (!session || tokenPayload.c !== collectionSlug || !sessionMatchesToken(session, tokenPayload)) return { kind: 'fail' } as Outcome
      const ref = sessionUserId(session)
      const decision = decideRefresh(toState(session), tokenPayload.refreshCount, now, opts.reuseInterval)
      if (decision === 'reject') return { kind: 'fail' } as Outcome
      if (decision === 'revoke') {
        await revokeSession(payload, slug, session.id, 'reuse', now, txReq)
        return { kind: 'fail' } as Outcome
      }
      if (decision === 'grace') {
        return { kind: 'ok', userId: ref.id, count: session.refreshCount, mode: 'grace' } as Outcome
      }
      // rotate: conditional update guards against a concurrent rotation of the same count
      const res: any = await payload.update({
        collection: slug as never,
        where: { and: [{ id: { equals: session.id } }, { refreshCount: { equals: session.refreshCount } }, { revokedAt: { exists: false } }] } as never,
        data: {
          refreshCount: session.refreshCount + 1,
          refreshedAt: new Date(now).toISOString(),
          expiresAt: new Date(now + opts.refreshTokenExpiration * 1000).toISOString(),
        } as never,
        overrideAccess: true,
        depth: 0,
        req: txReq as never,
      })
      if (!res?.docs?.length) return { kind: 'fail' } as Outcome
      return { kind: 'ok', userId: ref.id, count: session.refreshCount + 1, mode: 'rotate' } as Outcome
    })
    return result
  })
}

export function buildRefreshEndpoint(collectionSlug: string, opts: ResolvedOptions): Endpoint {
  return {
    path: `${opts.basePath}/refresh`,
    method: 'post',
    handler: async (req) => {
      const { payload } = req
      let body: any
      try {
        body = await req.json!()
      } catch {
        body = undefined
      }
      const keys = getKeys(payload, opts)
      const tp = decryptRefreshToken(keys.refresh, body?.refreshToken)
      // valid token: limit per session (carrier NAT users do not share a bucket); otherwise per IP
      const limited = await rateLimited(req, opts, 'refresh', tp ? `sid:${tp.sid}` : undefined)
      if (limited) return limited
      if (!tp) return genericUnauthorized()

      const outcome = await redeemRefresh(payload, opts, collectionSlug, tp)
      if (outcome.kind !== 'ok') return genericUnauthorized()

      const user: any = await payload
        .findByID({ collection: collectionSlug as never, id: outcome.userId, depth: 0, overrideAccess: true })
        .catch(() => null)
      if (!user) return genericUnauthorized()

      const { token, exp } = await signAccessToken(
        keys.access,
        { sub: String(outcome.userId), col: collectionSlug, sid: tp.sid },
        { issuer: opts.issuer, nowMs: opts.now(), ttlSeconds: opts.accessTokenExpiration },
      )
      const refreshToken = encryptRefreshToken(keys.refresh, { ...tp, refreshCount: outcome.count })
      delete user.sessions
      return Response.json({ user: { ...user, collection: collectionSlug }, refreshedToken: token, refreshToken, exp })
    },
  }
}
