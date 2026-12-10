// Framework-agnostic mobile auth client. See the README section "JavaScript client".
// Time: `now()` returns epoch MILLISECONDS (default Date.now); `exp` values are epoch SECONDS.
// `refreshed.grace` is always false: the server does not expose whether it served a grace-window
// replay, so the client cannot detect it.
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

const STORAGE_KEY = 'mobileAuth.refreshToken'
const DEFAULT_ENDPOINTS = {
  login: '/api/users/mobile/login',
  refresh: '/api/users/mobile/refresh',
  logout: '/api/users/mobile/logout',
  sessions: '/api/users/mobile/sessions',
}
const BACKOFF_BASE_MS = 1000
const BACKOFF_CAP_MS = 60_000

function assertSecureBaseUrl(baseUrl: string, allowInsecureHttp: boolean): void {
  let url: URL
  try {
    url = new URL(baseUrl)
  } catch {
    throw new Error('mobile-auth: baseUrl is not a valid URL')
  }
  if (url.protocol === 'https:') return
  if (url.protocol === 'http:') {
    const host = url.hostname
    if (allowInsecureHttp || host === 'localhost' || host === '127.0.0.1' || host === '10.0.2.2') return
    throw new Error('mobile-auth: refusing http:// baseUrl (set allowInsecureHttp to override)')
  }
  throw new Error('mobile-auth: baseUrl must be https://')
}

function decodeSid(token: string | null): string | null {
  if (!token) return null
  try {
    const part = token.split('.')[1]
    if (!part) return null
    let b64 = part.replace(/-/g, '+').replace(/_/g, '/')
    while (b64.length % 4) b64 += '='
    const json = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary')
    const payload = JSON.parse(decodeURIComponent(escape(json))) as { sid?: unknown }
    return typeof payload.sid === 'string' ? payload.sid : null
  } catch {
    return null
  }
}

class NetworkishError extends Error {}
class TransientRefreshError extends Error {}

export function createMobileAuthClient(options: MobileAuthClientOptions): MobileAuthClient {
  assertSecureBaseUrl(options.baseUrl, options.allowInsecureHttp === true)
  const baseUrl = options.baseUrl.replace(/\/+$/, '')
  const endpoints = { ...DEFAULT_ENDPOINTS, ...(options.endpoints ?? {}) }
  const storage = options.storage
  const doFetch: typeof fetch = (...a) => (options.fetch ?? globalThis.fetch)(...a)
  const now = options.now ?? (() => Date.now())
  const leeway = options.refreshLeewaySeconds ?? 60

  let token: string | null = null
  let exp: number | null = null
  let user: unknown | null = null
  let sid: string | null = null
  let inflight: Promise<void> | null = null
  let probing: Promise<'alive' | 'revoked' | 'unknown'> | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  let failures = 0
  let destroyed = false
  let offlinePending = false
  const listeners = new Set<(e: MobileAuthEvent) => void>()

  const emit = (e: MobileAuthEvent) => {
    for (const l of [...listeners]) {
      try {
        l(e)
      } catch {
        /* listener errors must not break auth */
      }
    }
  }
  const clearTimer = () => {
    if (timer) clearTimeout(timer)
    timer = null
  }
  const baseOrigin = new URL(baseUrl).origin
  const isForeignOrigin = (path: string) => {
    if (!/^https?:\/\//i.test(path)) return false
    try {
      return new URL(path).origin !== baseOrigin
    } catch {
      return true
    }
  }
  const url = (path: string) => (/^https?:\/\//i.test(path) ? path : baseUrl + (path.startsWith('/') ? '' : '/') + path)
  const remainingSeconds = () => (exp === null ? -Infinity : exp - now() / 1000)

  const clearMemory = () => {
    token = null
    exp = null
    user = null
    sid = null
    clearTimer()
  }
  const signOutLocal = async (reason: SignedOutReason) => {
    offlinePending = false
    clearMemory()
    failures = 0
    try {
      await storage.remove(STORAGE_KEY)
    } catch {
      /* best effort */
    }
    emit({ type: 'signedOut', reason })
  }

  const scheduleIn = (ms: number) => {
    clearTimer()
    if (destroyed) return
    timer = setTimeout(() => {
      timer = null
      void refresh('proactive').catch(() => {})
    }, Math.max(0, ms))
  }
  const scheduleProactive = () => {
    if (exp === null) return
    scheduleIn((exp - leeway - now() / 1000) * 1000)
  }

  const post = async (path: string, body: unknown, headers: Record<string, string> = {}) => {
    try {
      return await doFetch(url(path), {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
        body: JSON.stringify(body),
      })
    } catch {
      throw new NetworkishError('network error')
    }
  }

  const runRefresh = async (trigger: 'proactive' | 'resume' | 'retry-401' | 'cold-start' | 'manual'): Promise<void> => {
    let stored: string | null
    try {
      stored = await storage.get(STORAGE_KEY)
    } catch {
      stored = null
    }
    if (!stored) {
      await signOutLocal('no-stored-session')
      throw new Error('mobile-auth: no stored session')
    }
    let res: Response
    try {
      res = await post(endpoints.refresh, { refreshToken: stored })
    } catch (err) {
      return handleTransient(err instanceof Error ? err.message : 'network error')
    }
    if (res.status === 401 || res.status === 403) {
      await signOutLocal('refresh-rejected')
      throw new Error('mobile-auth: refresh rejected')
    }
    if (!res.ok) return handleTransient(`refresh failed with status ${res.status}`)
    let data: { user?: unknown; refreshedToken?: string; refreshToken?: string; exp?: number }
    try {
      data = await res.json()
    } catch {
      return handleTransient('invalid refresh response')
    }
    if (!data.refreshedToken || !data.refreshToken || typeof data.exp !== 'number') {
      return handleTransient('invalid refresh response')
    }
    // Persist the rotated refresh token BEFORE swapping the access token.
    await storage.set(STORAGE_KEY, data.refreshToken)
    token = data.refreshedToken
    exp = data.exp
    if (data.user !== undefined) user = data.user
    sid = decodeSid(token)
    failures = 0
    offlinePending = false
    scheduleProactive()
    emit({ type: 'refreshed', exp, sid, trigger, grace: false })
  }

  const handleTransient = (message: string): never => {
    failures += 1
    const retryInMs = Math.min(BACKOFF_CAP_MS, BACKOFF_BASE_MS * 2 ** (failures - 1))
    emit({ type: 'refreshError', message, retryInMs })
    scheduleIn(retryInMs)
    throw new TransientRefreshError(`mobile-auth: ${message}`)
  }

  function refresh(trigger: 'proactive' | 'resume' | 'retry-401' | 'cold-start' | 'manual' = 'manual'): Promise<void> {
    if (inflight) return inflight
    inflight = runRefresh(trigger).finally(() => {
      inflight = null
    })
    return inflight
  }

  let unsubscribeResume: (() => void) | null = null
  if (options.onResume) {
    unsubscribeResume = options.onResume(() => {
      if (destroyed || token === null) return
      if (remainingSeconds() <= leeway) void refresh('resume').catch(() => {})
      else scheduleProactive() // timers may have been throttled while backgrounded
    })
  }

  const resolveDevice = async (): Promise<DeviceInfo | undefined> => {
    const d = options.device
    if (!d) return undefined
    return typeof d === 'function' ? await d() : d
  }

  const authedFetch = async (path: string, init: RequestInit | undefined, usedToken: string): Promise<Response> => {
    const headers = new Headers(init?.headers)
    headers.set('Authorization', `Bearer ${usedToken}`)
    return doFetch(url(path), { ...init, headers, credentials: 'omit' })
  }

  // Non-rotating liveness check used on 403: a genuine "forbidden" must not burn a refresh rotation.
  const probeSession = (usedToken: string): Promise<'alive' | 'revoked' | 'unknown'> => {
    if (probing) return probing
    probing = authedFetch(endpoints.sessions, { method: 'GET' }, usedToken)
      .then((r): 'alive' | 'revoked' | 'unknown' => (r.status === 401 ? 'revoked' : r.ok ? 'alive' : 'unknown'))
      .catch((): 'unknown' => 'unknown')
      .finally(() => {
        probing = null
      })
    return probing
  }

  const client: MobileAuthClient = {
    async login(email, password) {
      const device = await resolveDevice()
      const res = await post(endpoints.login, { email, password, device })
      if (!res.ok) {
        const err = new Error(`mobile-auth: login failed (${res.status})`) as Error & { status: number }
        err.status = res.status
        throw err
      }
      const data = (await res.json()) as { user: unknown; token: string; exp: number; refreshToken: string }
      await storage.set(STORAGE_KEY, data.refreshToken)
      token = data.token
      exp = data.exp
      user = data.user
      sid = decodeSid(token)
      failures = 0
      scheduleProactive()
      emit({ type: 'signedIn', user, exp, sid })
      return { user, exp }
    },

    async fetch(path, init) {
      // Never send our Bearer token to another origin.
      if (isForeignOrigin(path)) return doFetch(path, { ...init, credentials: 'omit' })
      if (inflight) await inflight.catch(() => {})
      // After an offline cold start there is a stored session but no access token yet: try once now.
      if (token === null && offlinePending) await refresh('proactive').catch(() => {})
      if (token !== null && remainingSeconds() <= leeway) await refresh('proactive')
      if (token === null) throw new Error('mobile-auth: not signed in')
      const used = token
      const res = await authedFetch(path, init, used)
      if (res.status !== 401 && res.status !== 403) return res
      // 403 is what Payload returns when the mobile-jwt strategy rejects a revoked session.
      const was403 = res.status === 403
      // Another caller may already have refreshed since this request was sent.
      if (token === used) {
        if (was403 && (await probeSession(used)) !== 'revoked') return res
        if (token !== used) {
          // refreshed while probing: fall through to the retry below
        } else
        try {
          await refresh('retry-401')
        } catch (err) {
          if (was403) return res
          throw err
        }
      }
      if (token === null) {
        if (was403) return res
        throw new Error('mobile-auth: not signed in')
      }
      const retry = await authedFetch(path, init, token)
      if (retry.status === 401) await signOutLocal('unauthorized')
      return retry
    },

    async logout(opts) {
      const t = token
      let stored: string | null = null
      try {
        stored = await storage.get(STORAGE_KEY)
      } catch {
        /* best effort */
      }
      try {
        if (t || stored) {
          const q = opts?.allSessions ? '?allSessions=true' : ''
          const headers: Record<string, string> = { 'Content-Type': 'application/json' }
          if (t) headers.Authorization = `Bearer ${t}`
          // The refresh token lets the server revoke the session even if the access token has expired.
          await doFetch(url(endpoints.logout) + q, {
            method: 'POST',
            credentials: 'omit',
            headers,
            body: JSON.stringify(stored ? { refreshToken: stored } : {}),
          })
        }
      } catch {
        /* server failure must not block local sign-out */
      }
      await signOutLocal('logout')
    },

    async sessions() {
      const res = await client.fetch(endpoints.sessions, { method: 'GET' })
      if (!res.ok) throw new Error(`mobile-auth: sessions failed (${res.status})`)
      const data = (await res.json()) as unknown
      if (Array.isArray(data)) return data
      const o = data as { sessions?: unknown[]; docs?: unknown[] }
      return o.sessions ?? o.docs ?? []
    },

    async revokeSession(id) {
      const res = await client.fetch(`${endpoints.sessions}/${encodeURIComponent(id)}`, { method: 'DELETE' })
      if (!res.ok) throw new Error(`mobile-auth: revoke failed (${res.status})`)
    },

    on(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },

    async restore() {
      try {
        await refresh('cold-start')
        return true
      } catch (err) {
        // Keep the session on network error/5xx; the backoff retry is already scheduled.
        if (err instanceof TransientRefreshError) {
          offlinePending = true
          return 'offline'
        }
        return false
      }
    },

    refresh: () => refresh('manual'),

    getState() {
      return { signedIn: token !== null, user, exp, sid, refreshing: inflight !== null }
    },

    async debugGetRefreshToken() {
      if (!options.debug) throw new Error('mobile-auth: debug is disabled')
      return storage.get(STORAGE_KEY)
    },

    destroy() {
      destroyed = true
      clearTimer()
      unsubscribeResume?.()
      unsubscribeResume = null
      listeners.clear()
    },
  }
  return client
}
