export type RateLimitStore = {
  /**
   * Record one hit for key and return the hit count in the current window (including this hit)
   * and when that window ends (ms since epoch). Implement with Redis INCR+PEXPIRE or a DB row
   * to share limits across processes. The default in-memory store is per-process.
   */
  hit(key: string, windowMs: number): Promise<{ count: number; resetAt: number }>
}

export type MobileAuthOptions = {
  /** Auth collections that get mobile auth. Default ['users'] */
  collections?: string[]
  /** Access token lifetime in seconds. Default 900 */
  accessTokenExpiration?: number
  /** Session lifetime in seconds, extended on each refresh. Default 2592000 (30 days) */
  refreshTokenExpiration?: number
  /** Grace window in ms in which the previous refresh token still works. Default 30000 */
  reuseInterval?: number
  /** Strategy confirms the session is not revoked on every request. Default true */
  checkSessionOnEachRequest?: boolean
  /** Merged into config.cors */
  allowedOrigins?: string[]
  /** Optional separate secret (MOBILE_AUTH_SECRET); falls back to PAYLOAD_SECRET */
  secret?: string
  /** Endpoint prefix under each auth collection. Default '/mobile' */
  basePath?: string
  /** false to disable. Default { windowMs: 60000, max: 10 } */
  rateLimit?: false | { windowMs?: number; max?: number; store?: RateLimitStore; trustProxy?: boolean }
  /** Slug of the added collection. Default 'mobile-sessions' */
  sessionsSlug?: string
  /** Revoke all mobile sessions when the password changes. Default true */
  revokeOnPasswordChange?: boolean
  /** `iss` claim of access tokens. Default 'payload-mobile-auth' */
  issuer?: string
  /** Clock injection (ms since epoch). For tests. Default Date.now */
  now?: () => number
}

export type ResolvedOptions = Required<Omit<MobileAuthOptions, 'secret' | 'rateLimit'>> & {
  secret: string | undefined
  rateLimit: false | { windowMs: number; max: number; store: RateLimitStore; trustProxy: boolean }
}

export const DEFAULT_ORIGINS = [
  'capacitor://localhost',
  'ionic://localhost',
  'http://localhost',
  'https://localhost',
]

import { MemoryRateLimitStore } from './rateLimit.js'

export function resolveOptions(o: MobileAuthOptions = {}): ResolvedOptions {
  return {
    collections: o.collections ?? ['users'],
    accessTokenExpiration: o.accessTokenExpiration ?? 900,
    refreshTokenExpiration: o.refreshTokenExpiration ?? 2592000,
    reuseInterval: o.reuseInterval ?? 30000,
    checkSessionOnEachRequest: o.checkSessionOnEachRequest ?? true,
    allowedOrigins: o.allowedOrigins ?? DEFAULT_ORIGINS,
    secret: o.secret ?? process.env.MOBILE_AUTH_SECRET,
    basePath: o.basePath ?? '/mobile',
    rateLimit:
      o.rateLimit === false
        ? false
        : { windowMs: o.rateLimit?.windowMs ?? 60000, max: o.rateLimit?.max ?? 10, store: o.rateLimit?.store ?? new MemoryRateLimitStore(o.now ?? Date.now), trustProxy: o.rateLimit?.trustProxy ?? false },
    sessionsSlug: o.sessionsSlug ?? 'mobile-sessions',
    revokeOnPasswordChange: o.revokeOnPasswordChange ?? true,
    issuer: o.issuer ?? 'payload-mobile-auth',
    now: o.now ?? Date.now,
  }
}
