import type { PayloadRequest } from 'payload'
import type { RateLimitStore, ResolvedOptions } from './options.js'

/** Fixed-window in-memory store. Per-process: with several server instances each has its own counters. */
export class MemoryRateLimitStore implements RateLimitStore {
  private entries = new Map<string, { count: number; resetAt: number }>()
  constructor(private now: () => number = Date.now) {}

  async hit(key: string, windowMs: number): Promise<{ count: number; resetAt: number }> {
    const t = this.now()
    if (this.entries.size > 10_000) {
      for (const [k, e] of this.entries) if (e.resetAt <= t) this.entries.delete(k)
    }
    let e = this.entries.get(key)
    if (!e || e.resetAt <= t) {
      e = { count: 0, resetAt: t + windowMs }
      this.entries.set(key, e)
    }
    e.count += 1
    return { count: e.count, resetAt: e.resetAt }
  }
}

/**
 * Client IP for rate limiting.
 * trustProxy false (default): X-Forwarded-For / X-Real-IP are ignored (a client can set them freely).
 * The socket address is used when the runtime exposes one on the request; otherwise a single shared
 * 'direct' bucket (never skips the limit).
 * trustProxy true: the first hop of X-Forwarded-For is taken at face value (server must sit behind a
 * proxy that overwrites/appends it), then X-Real-IP, then 'unknown'.
 */
export function clientIp(req: Pick<PayloadRequest, 'headers'>, trustProxy = false): string {
  if (trustProxy) {
    const xff = req.headers?.get('x-forwarded-for')
    const first = xff?.split(',')[0]?.trim()
    if (first) return first
    return req.headers?.get('x-real-ip')?.trim() || 'unknown'
  }
  const r = req as any
  const addr = r.ip ?? r.socket?.remoteAddress ?? r.req?.socket?.remoteAddress
  return typeof addr === 'string' && addr ? addr : 'direct'
}

/** True when clientIp() yields a real address (trusted proxy header or a socket address), not a shared fallback. */
export function hasClientIp(req: Pick<PayloadRequest, 'headers'>, trustProxy = false): boolean {
  const ip = clientIp(req, trustProxy)
  return ip !== 'direct' && ip !== 'unknown'
}

/** Returns a 429 Response when the caller is over the limit for this endpoint, else null. */
export async function rateLimited(req: PayloadRequest, opts: ResolvedOptions, endpoint: string, key?: string): Promise<Response | null> {
  const rl = opts.rateLimit
  if (!rl) return null
  const { count, resetAt } = await rl.store.hit(`${endpoint}:${key ?? clientIp(req, rl.trustProxy)}`, rl.windowMs)
  if (count <= rl.max) return null
  const retryAfter = Math.max(1, Math.ceil((resetAt - opts.now()) / 1000))
  return new Response(JSON.stringify({ errors: [{ message: 'Too many requests' }] }), {
    status: 429,
    headers: { 'Content-Type': 'application/json', 'Retry-After': String(retryAfter) },
  })
}
