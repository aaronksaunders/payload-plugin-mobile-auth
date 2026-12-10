import type { Endpoint, Payload } from 'payload'
import type { ResolvedOptions } from '../options.js'
import { bindingDigest, signAccessToken } from '../crypto/accessToken.js'
import { decryptRefreshToken, encryptRefreshToken, type RefreshPayload } from '../crypto/refreshToken.js'
import { genericUnauthorized } from '../errors.js'
import { rateLimited } from '../rateLimit.js'
import { decideRefresh } from '../refreshDecision.js'
import { findSession, getKeys, revokeSession, sessionMatchesToken, sessionUserId, toState, userForResponse, withLock, withTransaction } from '../session.js'

type Outcome = { kind: 'ok'; userId: string | number; count: number; mode: 'rotate' | 'grace' } | { kind: 'fail' }

/**
 * Core refresh transition. Exported so tests / property models can drive it directly.
 * Guards, in order: per-session in-process lock, DB transaction when the adapter has one,
 * and an atomic conditional update on refreshCount and revokedAt, so a double rotation cannot
 * commit and a rotation cannot undo a revocation.
 */
export async function redeemRefresh(
  payload: Payload,
  opts: ResolvedOptions,
  collectionSlug: string,
  tokenPayload: RefreshPayload,
): Promise<Outcome> {
  const slug = opts.sessionsSlug
  const attempt = async () => {
    const { result } = await withTransaction<Outcome | 'conflict'>(payload, async (txReq) => {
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
      // rotate: one conditional UPDATE that writes only these columns. Not payload.update(), which reads the row
      // and writes all of it back, undoing a logout or revoke committed in between.
      const rotated = await payload.db.updateOne({
        collection: slug as never,
        where: { and: [{ id: { equals: session.id } }, { refreshCount: { equals: session.refreshCount } }, { revokedAt: { exists: false } }] },
        data: {
          refreshCount: session.refreshCount + 1,
          refreshedAt: new Date(now).toISOString(),
          expiresAt: new Date(now + opts.refreshTokenExpiration * 1000).toISOString(),
          updatedAt: new Date().toISOString(),
        },
        options: { atomic: true }, // SQL adapters otherwise select first, then update; MongoDB is always atomic
        req: txReq,
      })
      if (!rotated) return 'conflict'
      return { kind: 'ok', userId: ref.id, count: session.refreshCount + 1, mode: 'rotate' } as Outcome
    })
    return result
  }
  return withLock(`${slug}:${tokenPayload.sid}`, async () => {
    // A conflict means the row changed after it was read (another server process rotated it, or it was revoked):
    // decide again on the fresh row, which gives the grace answer or a refusal.
    const first = await attempt()
    if (first !== 'conflict') return first
    const second = await attempt()
    return second === 'conflict' ? { kind: 'fail' } : second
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
        { sub: String(outcome.userId), col: collectionSlug, sid: tp.sid, bnd: bindingDigest(tp.b) },
        { issuer: opts.issuer, nowMs: opts.now(), ttlSeconds: opts.accessTokenExpiration },
      )
      const refreshToken = encryptRefreshToken(keys.refresh, { ...tp, refreshCount: outcome.count })
      return Response.json({ user: await userForResponse(payload, collectionSlug, user), refreshedToken: token, refreshToken, exp })
    },
  }
}
