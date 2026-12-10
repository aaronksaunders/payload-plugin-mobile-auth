import { jwtVerify, SignJWT } from 'jose'

export const AUDIENCE = 'payload-mobile'

export type AccessClaims = { sub: string; col: string; sid: string }

export async function signAccessToken(
  key: Uint8Array,
  claims: AccessClaims,
  opts: { issuer: string; nowMs: number; ttlSeconds: number },
): Promise<{ token: string; exp: number }> {
  const iat = Math.floor(opts.nowMs / 1000)
  const exp = iat + opts.ttlSeconds
  const token = await new SignJWT({ col: claims.col, sid: claims.sid })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.sub)
    .setAudience(AUDIENCE)
    .setIssuer(opts.issuer)
    .setIssuedAt(iat)
    .setExpirationTime(exp)
    .sign(key)
  return { token, exp }
}

/** Throws on any failure (signature, aud, iss, exp, shape). */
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
  if (typeof payload.sub !== 'string' || typeof payload.col !== 'string' || typeof payload.sid !== 'string' || typeof payload.exp !== 'number') {
    throw new Error('bad claims')
  }
  return { sub: payload.sub, col: payload.col, sid: payload.sid, exp: payload.exp }
}
