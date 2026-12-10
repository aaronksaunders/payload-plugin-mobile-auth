import type { AuthStrategy } from 'payload'
import type { ResolvedOptions } from './options.js'
import { verifyAccessToken } from './crypto/accessToken.js'
import { findSession, getKeys, sessionMatchesAccessToken, sessionUserId, toState } from './session.js'

export function buildStrategy(collectionSlug: string, opts: ResolvedOptions): AuthStrategy {
  return {
    name: 'mobile-jwt',
    authenticate: async ({ headers, payload }) => {
      try {
        const auth = headers.get('Authorization')
        if (!auth || !auth.startsWith('Bearer ')) return { user: null }
        const token = auth.slice(7).trim()
        const now = opts.now()
        let claims
        try {
          claims = await verifyAccessToken(getKeys(payload, opts).access, token, { issuer: opts.issuer, nowMs: now })
        } catch {
          return { user: null } // not ours (e.g. Payload's own JWT): let other strategies run
        }
        if (claims.col !== collectionSlug) return { user: null }

        if (opts.checkSessionOnEachRequest) {
          const session = await findSession(payload, opts.sessionsSlug, claims.sid)
          if (!session) return { user: null }
          const st = toState(session)
          if (st.revokedAt || st.expiresAt <= now) return { user: null }
          const ref = sessionUserId(session)
          if (String(ref.id) !== claims.sub) return { user: null }
          // Same row the token was issued for, not a later row that reuses its id.
          if (!sessionMatchesAccessToken(session, claims.bnd)) return { user: null }
        }

        const user = await payload.findByID({ collection: collectionSlug as never, id: claims.sub, depth: 0, overrideAccess: true }).catch(() => null)
        if (!user) return { user: null }
        return { user: { ...(user as object), collection: collectionSlug, _strategy: 'mobile-jwt', _sid: claims.sid } as never }
      } catch {
        return { user: null }
      }
    },
  }
}
