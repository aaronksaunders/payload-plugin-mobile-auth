# Types

## Server

```ts
import type { MobileAuthOptions, RateLimitStore, RefreshDecision, SessionState } from '@clearlyinnovative/payload-plugin-mobile-auth'
```

### MobileAuthOptions

```ts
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
```

### RefreshDecision and SessionState

```ts
export type SessionState = {
  refreshCount: number
  refreshedAt: number // ms epoch
  expiresAt: number // ms epoch
  revokedAt?: number | null
}

export type RefreshDecision = 'rotate' | 'grace' | 'revoke' | 'reject'
```

## Client

```ts
import type { TokenStorage, DeviceInfo, MobileAuthClientOptions, MobileAuthEvent, MobileAuthState, MobileAuthClient, SignedOutReason } from '@clearlyinnovative/payload-plugin-mobile-auth/client'
```

```ts
export interface TokenStorage {
  get(key: string): Promise<string | null>
  set(key: string, value: string): Promise<void>
  remove(key: string): Promise<void>
}

export interface DeviceInfo {
  label?: string
  platform?: string
  deviceModel?: string
  osVersion?: string
  appVersion?: string
}

export interface MobileAuthClientOptions {
  baseUrl: string
  storage: TokenStorage
  device?: DeviceInfo | (() => DeviceInfo | Promise<DeviceInfo>)
  /** Paths relative to baseUrl; override for the Payload 4 switch. */
  endpoints?: { login?: string; refresh?: string; logout?: string; sessions?: string }
  fetch?: typeof fetch
  now?: () => number
  /** Seconds before exp to refresh proactively. Default 60. */
  refreshLeewaySeconds?: number
  /** Optional hook to subscribe to app resume (for example Capacitor's App state or React Native's AppState). Returns an unsubscribe. */
  onResume?: (cb: () => void) => () => void
  /** Allow a non-local http:// baseUrl, which is otherwise refused. Default false. */
  allowInsecureHttp?: boolean
  /** Enables debugGetRefreshToken. Default false. */
  debug?: boolean
}

export type SignedOutReason = 'logout' | 'refresh-rejected' | 'unauthorized' | 'no-stored-session'

export type MobileAuthEvent =
  | { type: 'signedIn'; user: unknown; exp: number; sid: string | null }
  | { type: 'refreshed'; exp: number; sid: string | null; trigger: 'proactive' | 'resume' | 'retry-401' | 'cold-start' | 'manual'; grace: boolean }
  | { type: 'signedOut'; reason: SignedOutReason }
  | { type: 'refreshError'; message: string; retryInMs: number }

export interface MobileAuthState {
  signedIn: boolean
  user: unknown | null
  /** Access token expiry, epoch seconds; null when signed out. */
  exp: number | null
  /** Session id decoded from the access token's `sid` claim (not secret). */
  sid: string | null
  refreshing: boolean
}

export interface MobileAuthClient {
  login(email: string, password: string): Promise<{ user: unknown; exp: number }>
  /**
   * Authenticated fetch. `path` is relative to baseUrl, or an absolute URL. The Bearer token is attached
   * ONLY to requests for baseUrl's origin; an absolute URL on any other origin gets a plain fetch
   * (credentials omitted, no Authorization, no refresh/sign-out handling).
   * A 401 or 403 on a Bearer request triggers one single-flight refresh and one retry (a revoked session
   * surfaces as 403 from Payload, so 403 is treated like 401; a genuine 403 simply comes back again).
   */
  fetch(path: string, init?: RequestInit): Promise<Response>
  logout(opts?: { allSessions?: boolean }): Promise<void>
  sessions(): Promise<unknown[]>
  revokeSession(id: string): Promise<void>
  on(listener: (e: MobileAuthEvent) => void): () => void
  /**
   * Cold start: refresh from storage. Resolves true when signed in, false when there is no session or the
   * server rejected it (storage cleared), and 'offline' when the server could not be reached (network/5xx):
   * the stored token is kept and the normal backoff retry is scheduled; a later success emits `refreshed`.
   * Existing `if (await restore())` callers still treat 'offline' as truthy, i.e. keep the user signed in.
   */
  restore(): Promise<boolean | 'offline'>
  /** Force a refresh now (single-flight shared with automatic refreshes). */
  refresh(): Promise<void>
  getState(): MobileAuthState
  /** Debugging only: read the stored refresh token. Disabled unless options.debug is true. */
  debugGetRefreshToken(): Promise<string | null>
  /** Stop timers and resume listeners. */
  destroy(): void
}
```
