import { hkdfSync } from 'node:crypto'

export type MobileKeys = { access: Uint8Array; refresh: Buffer }

const cache = new Map<string, MobileKeys>()

/** Derive two independent 32-byte keys with HKDF-SHA256. Never Payload's own JWT key. */
export function deriveKeys(secret: string): MobileKeys {
  const hit = cache.get(secret)
  if (hit) return hit
  const ikm = Buffer.from(secret, 'utf8')
  const salt = Buffer.alloc(0)
  const derive = (info: string) => Buffer.from(hkdfSync('sha256', ikm, salt, info, 32))
  const keys = { access: new Uint8Array(derive('mobile-auth/access')), refresh: derive('mobile-auth/refresh') }
  cache.set(secret, keys)
  return keys
}

/** MOBILE_AUTH_SECRET (or explicit option) wins, else Payload's secret. */
export function resolveSecret(optionSecret: string | undefined, payloadSecret: string | undefined): string {
  const s = optionSecret || process.env.MOBILE_AUTH_SECRET || payloadSecret
  if (!s) throw new Error('payload-plugin-mobile-auth: no secret available (set PAYLOAD_SECRET or MOBILE_AUTH_SECRET)')
  return s
}
