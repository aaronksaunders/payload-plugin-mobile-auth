/**
 * Regression tests for the fixes released in 0.2.1. Each of these failed on 0.2.0.
 */
import { afterAll, describe, expect, it } from 'vitest'
import { SignJWT } from 'jose'
import { AUDIENCE } from '../src/crypto/accessToken.js'
import { deriveKeys } from '../src/crypto/keys.js'
import { boundKey, MAX_KEY_LENGTH, MemoryRateLimitStore } from '../src/rateLimit.js'
import { bearer, boot, createUser, EMAIL, EMAIL_B, loginAs, PASSWORD, SECRET, sessionsOf, type Ctx } from './helpers.js'
import { changeSessionId, prepareIdReuse, TEST_DB } from './db.js'

const ctxs: Ctx[] = []
const up = async (o: Parameters<typeof boot>[0]) => {
  const c = await boot(o)
  ctxs.push(c)
  return c
}
afterAll(async () => {
  for (const c of ctxs) await c.payload.destroy()
})
const me = async (H: Ctx, token: string) => (await H.call('get', '/users/me', { headers: bearer(token) })).json?.user ?? null

describe('1. an access token is bound to the session row it was issued for', () => {
  it('a token of a deleted session does not come back to life when a new session reuses the id', async () => {
    const H = await up({ key: 'sec-bind1', plugin: { rateLimit: false } })
    const stolen = (await H.login()).json
    expect((await me(H, stolen.token))?.email).toBe(EMAIL)
    const sid = String((await sessionsOf(H))[0].id)
    await H.payload.delete({ collection: 'mobile-sessions' as never, id: sid, overrideAccess: true })
    expect(await me(H, stolen.token)).toBeNull()

    await prepareIdReuse(H.payload, sid)
    const fresh = (await H.login()).json // the same user signs in again
    let rows = await sessionsOf(H)
    expect(rows.length).toBe(1)
    const naturallyReused = String(rows[0].id) === sid
    if (!naturallyReused) await changeSessionId(H.payload, rows[0].id, sid) // force the collision the attack relies on
    rows = await sessionsOf(H)
    expect(String(rows[0].id)).toBe(sid)
    if (TEST_DB === 'sqlite') expect(naturallyReused).toBe(true) // SQLite hands the id out again by itself

    expect(await me(H, stolen.token)).toBeNull()
    expect((await H.call('get', '/users/mobile/sessions', { headers: bearer(stolen.token) })).status).toBe(401)
    // the new session's own token is fine (when its row kept the id it was issued for)
    if (naturallyReused) expect((await me(H, fresh.token))?.email).toBe(EMAIL)
  })

  it.runIf(TEST_DB === 'sqlite')('a deleted user\'s token never signs in a new user that reuses the user id and the session id', async () => {
    const H = await up({ key: 'sec-bind2', plugin: { rateLimit: false } })
    const mallory = await createUser(H, 'mallory@example.com')
    const m = (await loginAs(H, 'mallory@example.com')).json
    expect((await me(H, m.token))?.email).toBe('mallory@example.com')
    const mSid = String((await sessionsOf(H))[0].id)
    await H.payload.delete({ collection: 'users', id: mallory.id })
    expect(await me(H, m.token)).toBeNull()

    const victim = await createUser(H, 'victim@example.com')
    expect(String(victim.id)).toBe(String(mallory.id)) // SQLite reuses the user id
    const v = (await loginAs(H, 'victim@example.com')).json
    expect(String((await sessionsOf(H))[0].id)).toBe(mSid) // ... and the session id

    expect(await me(H, m.token)).toBeNull()
    expect((await me(H, v.token))?.email).toBe('victim@example.com')
  })

  it('a token issued before 0.2.1 (no binding claim) is refused once, and a refresh recovers', async () => {
    const H = await up({ key: 'sec-bind3', plugin: { rateLimit: false } })
    const a = (await H.login()).json
    const row = (await sessionsOf(H))[0]
    const iat = Math.floor(H.clock.t / 1000)
    const legacy = await new SignJWT({ col: 'users', sid: String(row.id) })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(String(a.user.id))
      .setAudience(AUDIENCE)
      .setIssuer('payload-mobile-auth')
      .setIssuedAt(iat)
      .setExpirationTime(iat + 900)
      .sign(deriveKeys(SECRET).access)
    expect(await me(H, legacy)).toBeNull()
    expect((await H.call('get', '/users/mobile/sessions', { headers: bearer(legacy) })).status).toBe(401)
    // the refresh token issued by 0.2.0 has the same format: the client refreshes and carries on
    const r = await H.call('post', '/users/mobile/refresh', { body: { refreshToken: a.refreshToken } })
    expect(r.status).toBe(200)
    expect((await me(H, r.json.refreshedToken))?.email).toBe(EMAIL)
    expect((await sessionsOf(H))[0].revokedAt).toBeFalsy()
  })

  it('a token with another session\'s binding is refused', async () => {
    const H = await up({ key: 'sec-bind4', plugin: { rateLimit: false } })
    const a = (await H.login()).json
    await H.login()
    const [s1, s2] = await sessionsOf(H)
    const claims = JSON.parse(Buffer.from(a.token.split('.')[1], 'base64url').toString())
    expect(claims.sid).toBe(String(s1.id))
    const iat = Math.floor(H.clock.t / 1000)
    const forged = await new SignJWT({ col: 'users', sid: String(s2.id), bnd: claims.bnd })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(claims.sub)
      .setAudience(AUDIENCE)
      .setIssuer('payload-mobile-auth')
      .setIssuedAt(iat)
      .setExpirationTime(iat + 900)
      .sign(deriveKeys(SECRET).access)
    expect(await me(H, forged)).toBeNull()
    expect((await me(H, a.token))?.email).toBe(EMAIL)
  })
})

describe('2. a mobile token cannot be exchanged for a Payload JWT', () => {
  for (const useSessions of [false, true]) {
    it(`POST /users/refresh-token with a mobile Bearer token is 403 (auth.useSessions: ${useSessions})`, async () => {
      const H = await up({ key: `sec-xchg-${useSessions}`, plugin: { rateLimit: false }, users: { auth: { useSessions } } })
      const a = (await H.login()).json
      const r = await H.call('post', '/users/refresh-token', { headers: bearer(a.token) })
      expect(r.status).toBe(403)
      expect(r.json?.refreshedToken).toBeUndefined()
      // Payload's own tokens still refresh
      const stock = (await H.call('post', '/users/login', { body: { email: EMAIL, password: PASSWORD } })).json
      const ok = await H.call('post', '/users/refresh-token', { headers: { authorization: `JWT ${stock.token}` } })
      expect(ok.status).toBe(200)
      expect(typeof ok.json.refreshedToken).toBe('string')
    })
  }
})

describe('3. login and refresh return the user as that user may read it', () => {
  const fields = [
    { name: 'nickname', type: 'text' },
    { name: 'internalNote', type: 'text', access: { read: () => false } },
    { name: 'ownNote', type: 'text', access: { read: ({ req, id }: any) => Boolean(req.user) && String(req.user.id) === String(id) } },
  ]

  it('field-level read access is applied; other fields keep the documented shape', async () => {
    const H = await up({ key: 'sec-fields1', plugin: { rateLimit: false }, users: { fields } })
    const u = (await H.payload.find({ collection: 'users', limit: 1 })).docs[0]
    await H.payload.update({ collection: 'users', id: u.id, data: { nickname: 'Al', internalNote: 'staff only', ownNote: 'mine' } as never })
    const a = await H.login()
    expect(a.status).toBe(200)
    for (const user of [a.json.user, (await H.call('post', '/users/mobile/refresh', { body: { refreshToken: a.json.refreshToken } })).json.user]) {
      expect(user.internalNote).toBeUndefined()
      expect(JSON.stringify(user)).not.toContain('staff only')
      expect(user).toMatchObject({ id: u.id, email: EMAIL, collection: 'users', nickname: 'Al', ownNote: 'mine' })
      expect(user.sessions).toBeUndefined()
      expect(user._strategy).toBeUndefined()
      expect(user.hash).toBeUndefined()
      expect(user.salt).toBeUndefined()
    }
  })

  it('when users may not read their own document, only id, email and collection are returned', async () => {
    const H = await up({ key: 'sec-fields2', plugin: { rateLimit: false }, users: { fields, access: { read: () => false } } })
    const u = (await H.payload.find({ collection: 'users', limit: 1 })).docs[0]
    await H.payload.update({ collection: 'users', id: u.id, data: { nickname: 'Al', internalNote: 'staff only' } as never })
    const a = await H.login()
    expect(a.status).toBe(200)
    expect(a.json.user).toEqual({ id: u.id, email: EMAIL, collection: 'users' })
    const r = await H.call('post', '/users/mobile/refresh', { body: { refreshToken: a.json.refreshToken } })
    expect(r.status).toBe(200)
    expect(r.json.user).toEqual({ id: u.id, email: EMAIL, collection: 'users' })
  })

  it('a where-style read rule that matches the user themselves returns the full readable document', async () => {
    const H = await up({
      key: 'sec-fields3',
      plugin: { rateLimit: false },
      users: { fields, access: { read: ({ req }: any) => (req.user ? { id: { equals: req.user.id } } : false) } },
    })
    await createUser(H, EMAIL_B)
    const b = (await loginAs(H, EMAIL_B)).json
    expect(b.user.email).toBe(EMAIL_B)
    expect(b.user.createdAt).toBeTruthy()
  })
})

describe('4. rate-limit memory is bounded', () => {
  it('keys handed to the store are short, whatever the login body contains', async () => {
    const seen: string[] = []
    const store = { hit: async (k: string) => (seen.push(k), { count: 1, resetAt: Date.now() + 1000 }) }
    const H = await up({ key: 'sec-rl1', plugin: { rateLimit: { store } } })
    const huge = 'a'.repeat(200_000) + '@example.com'
    expect((await loginAs(H, huge, 'x')).status).toBe(401)
    expect((await loginAs(H, huge, 'x')).status).toBe(401)
    expect(seen.length).toBe(2)
    expect(seen[0].length).toBeLessThanOrEqual(MAX_KEY_LENGTH)
    expect(seen[0]).toBe(seen[1]) // still one bucket per email
    expect((await loginAs(H, 'b'.repeat(200_000) + '@example.com', 'x')).status).toBe(401)
    expect(seen[2]).not.toBe(seen[0])
  })

  it('a long email is still limited like a short one', async () => {
    const H = await up({ key: 'sec-rl2', plugin: { rateLimit: { max: 2, windowMs: 60000 } } })
    const huge = 'c'.repeat(5000) + '@example.com'
    const st: number[] = []
    for (let i = 0; i < 4; i++) st.push((await loginAs(H, huge, 'x')).status)
    expect(st).toEqual([401, 401, 429, 429])
  })

  it('the in-memory store drops expired entries without waiting for 10,000 keys', async () => {
    let t = 1_000_000
    const store = new MemoryRateLimitStore(() => t)
    for (let i = 0; i < 500; i++) await store.hit(`login:email:user${i}@example.com`, 60_000)
    expect(store.size).toBe(500)
    t += 61_000
    await store.hit('login:email:someone@example.com', 60_000)
    expect(store.size).toBe(1)
  })

  it('the in-memory store never holds more than maxEntries keys, and never stores a long key', async () => {
    let t = 1_000_000
    const store = new MemoryRateLimitStore(() => t, 100)
    for (let i = 0; i < 1000; i++) await store.hit(`k${i}`, 60_000)
    expect(store.size).toBe(100)
    // counting still works for a key that is present
    expect((await store.hit('k999', 60_000)).count).toBe(2)
    const long = 'x'.repeat(1_000_000)
    expect(boundKey(long).length).toBeLessThanOrEqual(MAX_KEY_LENGTH)
    expect((await store.hit(long, 60_000)).count).toBe(1)
    expect((await store.hit(long, 60_000)).count).toBe(2)
  })
})
