import { createHash } from 'node:crypto'
import { jwtVerify, SignJWT } from 'jose'

export const AUDIENCE = 'payload-mobile'

/**
 * `bnd` ties the token to one session row: a digest of that row's bindingId. Database ids can be reused after a
 * delete (SQLite does), so the id alone does not say which row, or which user, a token was issued for.
 */
export type AccessClaims = { sub: string; col: string; sid: string; bnd: string }

/** What goes into `bnd`: a one-way digest, so the bindingId itself never leaves the server in readable form. */
export function bindingDigest(bindingId: string): string {
  return createHash('sha256').update(`mobile-auth/access-binding:${bindingId}`).digest('base64url').slice(0, 22)
}

export async function signAccessToken(
  key: Uint8Array,
  claims: AccessClaims,
  opts: { issuer: string; nowMs: number; ttlSeconds: number },
): Promise<{ token: string; exp: number }> {
  const iat = Math.floor(opts.nowMs / 1000)
  const exp = iat + opts.ttlSeconds
  const token = await new SignJWT({ col: claims.col, sid: claims.sid, bnd: claims.bnd })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.sub)
    .setAudience(AUDIENCE)
    .setIssuer(opts.issuer)
    .setIssuedAt(iat)
    .setExpirationTime(exp)
    .sign(key)
  return { token, exp }
}

/** Throws on any failure (signature, aud, iss, exp, shape). A token without `bnd` (issued before 0.2.1) is a failure. */
export async function verifyAccessToken(
  key: Uint8Array,
  token: string,
  opts: { issuer: string; nowMs: number },
): Promise<AccessClaims & { exp: number }> {
  const { payload } = await jwtVerify(token, key, {
    algorithms: ['HS256'],
    audience: AUDIENCE,
    issuer: opts.issuer,
    currentDate: new Date(opts.nowMs),
  })
  if (typeof payload.sub !== 'string' || typeof payload.col !== 'string' || typeof payload.sid !== 'string' || typeof payload.bnd !== 'string' || !payload.bnd || typeof payload.exp !== 'number') {
    throw new Error('bad claims')
  }
  return { sub: payload.sub, col: payload.col, sid: payload.sid, bnd: payload.bnd, exp: payload.exp }
}
