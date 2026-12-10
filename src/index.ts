import type { CollectionConfig, Config, Plugin } from 'payload'
import { buildSessionsCollection } from './collections/sessions.js'
import { buildLoginEndpoint } from './endpoints/login.js'
import { buildRefreshEndpoint } from './endpoints/refresh.js'
import { resolveOptions, type MobileAuthOptions } from './options.js'
import { buildStrategy } from './strategy.js'
import { buildAdminRevokeEndpoint } from './endpoints/adminRevoke.js'
import { buildListSessionsEndpoint, buildLogoutEndpoint, buildRevokeSessionEndpoint } from './endpoints/sessions.js'
import { buildBlockStockRefreshHook, buildPasswordChangeHook, buildUserDeleteHook } from './hooks.js'
export { MemoryRateLimitStore } from './rateLimit.js'
export type { RateLimitStore } from './options.js'

export type { MobileAuthOptions } from './options.js'
export { decideRefresh } from './refreshDecision.js'
export type { RefreshDecision, SessionState } from './refreshDecision.js'
export { redeemRefresh } from './endpoints/refresh.js'
export { GENERIC_401_BODY } from './errors.js'

/** Always returns the object shape so 'Authorization' is explicitly allowed in cors.headers. */
function mergeCors(cors: Config['cors'], origins: string[]): Config['cors'] {
  if (cors === '*') return cors // warned in onInit (no logger exists at plugin time)
  const uniq = (a: string[]) => [...new Set(a)]
  const withAuth = (h: string[] = []) => (h.some((x) => x.toLowerCase() === 'authorization') ? h : [...h, 'Authorization'])
  if (Array.isArray(cors)) return { origins: uniq([...cors, ...origins]), headers: ['Authorization'] }
  if (cors && typeof cors === 'object') {
    return { ...cors, origins: Array.isArray(cors.origins) ? uniq([...cors.origins, ...origins]) : cors.origins, headers: withAuth(cors.headers) }
  }
  return { origins, headers: ['Authorization'] }
}

export const mobileAuth =
  (options: MobileAuthOptions = {}): Plugin =>
  (incoming: Config): Config => {
    const opts = resolveOptions(options)
    const config: Config = { ...incoming }
    const existing = config.collections ?? []

    const collections: CollectionConfig[] = existing.map((c): CollectionConfig => {
      if (!opts.collections.includes(c.slug)) return c
      if (!c.auth) {
        console.warn(`[payload-plugin-mobile-auth] collection "${c.slug}" has no auth enabled: skipped.`)
        return c
      }
      const auth = c.auth === true ? {} : c.auth
      return {
        ...c,
        auth: { ...auth, strategies: [...(auth.strategies ?? []), buildStrategy(c.slug, opts)] },
        endpoints:
          c.endpoints === false
            ? (false as const)
            : [
                ...(c.endpoints ?? []),
                buildLoginEndpoint(c.slug, opts),
                buildRefreshEndpoint(c.slug, opts),
                buildLogoutEndpoint(c.slug, opts),
                buildListSessionsEndpoint(c.slug, opts),
                buildRevokeSessionEndpoint(c.slug, opts),
              ],
        hooks: {
          ...c.hooks,
          beforeOperation: [...(c.hooks?.beforeOperation ?? []), buildBlockStockRefreshHook()],
          afterOperation: [...(c.hooks?.afterOperation ?? []), buildPasswordChangeHook(c.slug, opts)],
          beforeDelete: [...(c.hooks?.beforeDelete ?? []), buildUserDeleteHook(c.slug, opts)],
        },
      }
    })

    if (!collections.some((c) => c.slug === opts.sessionsSlug)) {
      collections.push(buildSessionsCollection(opts.sessionsSlug, opts.collections, opts))
    }

    const prevOnInit = config.onInit
    return {
      ...config,
      collections,
      cors: mergeCors(config.cors, opts.allowedOrigins),
      onInit: async (payload) => {
        if (prevOnInit) await prevOnInit(payload)
        if (payload.config.cors === '*') {
          payload.logger.warn('[payload-plugin-mobile-auth] config.cors is "*": left unchanged, so browser callers from any origin are allowed.')
        }
      },
    }
  }
