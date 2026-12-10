import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

const PREFIX = 'v2.'

/** sid + refreshCount, plus the session binding: b = bindingId, u = user id (string), c = auth collection slug. */
export type RefreshPayload = { sid: string; refreshCount: number; b: string; u: string; c: string }

/** 'v2.' + base64url(iv(12) | ciphertext | tag(16)), AES-256-GCM. */
export function encryptRefreshToken(key: Buffer, p: RefreshPayload): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ct = Buffer.concat([cipher.update(JSON.stringify({ sid: p.sid, refreshCount: p.refreshCount, b: p.b, u: p.u, c: p.c }), 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return PREFIX + Buffer.concat([iv, ct, tag]).toString('base64url')
}

/** Returns null on any failure (bad prefix, bad tag, bad shape). Never throws. */
export function decryptRefreshToken(key: Buffer, token: unknown): RefreshPayload | null {
  try {
    if (typeof token !== 'string' || !token.startsWith(PREFIX)) return null
    const raw = Buffer.from(token.slice(PREFIX.length), 'base64url')
    if (raw.length < 12 + 16 + 1) return null
    const iv = raw.subarray(0, 12)
    const tag = raw.subarray(raw.length - 16)
    const ct = raw.subarray(12, raw.length - 16)
    const d = createDecipheriv('aes-256-gcm', key, iv)
    d.setAuthTag(tag)
    const json = JSON.parse(Buffer.concat([d.update(ct), d.final()]).toString('utf8'))
    if (typeof json?.sid !== 'string' || !Number.isInteger(json?.refreshCount) || json.refreshCount < 0) return null
    if (typeof json.b !== 'string' || !json.b || typeof json.u !== 'string' || !json.u || typeof json.c !== 'string' || !json.c) return null
    return { sid: json.sid, refreshCount: json.refreshCount, b: json.b, u: json.u, c: json.c }
  } catch {
    return null
  }
}
