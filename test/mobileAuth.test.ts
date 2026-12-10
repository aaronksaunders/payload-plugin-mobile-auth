import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { boot, EMAIL, flipByte, PASSWORD, type Ctx } from './helpers.js'
import { decideRefresh } from '../src/index.js'
import { GENERIC_401_BODY } from '../src/errors.js'
import { deriveKeys } from '../src/crypto/keys.js'
import { decryptRefreshToken } from '../src/crypto/refreshToken.js'
import { SECRET } from './helpers.js'
import { expectsTransactions, TEST_DB } from './db.js'
const dec = (t: string) => {
  const r = decryptRefreshToken(deriveKeys(SECRET).refresh, t)
  if (!r) throw new Error('refresh token did not decrypt with the HKDF key')
  return r
}

let A: Ctx // with plugin
let P: Ctx // plain payload, same secret, no plugin

beforeAll(async () => {
  A = await boot({ key: 'with-plugin', plugin: { accessTokenExpiration: 60, rateLimit: false } })
  P = await boot({ key: 'plain', plugin: false })
})
afterAll(async () => {
  await A?.payload.destroy()
  await P?.payload.destroy()
})

const bearer = (t: string) => ({ authorization: `Bearer ${t}` })

describe('a. login + strategies', () => {
  it('login returns {user, token, exp, refreshToken}', async () => {
    const r = await A.login()
    expect(r.status).toBe(200)
    expect(Object.keys(r.json).sort()).toEqual(['exp', 'refreshToken', 'token', 'user'])
    expect(r.json.user.email).toBe(EMAIL)
    expect(r.json.user.hash).toBeUndefined()
    expect(r.json.refreshToken.startsWith('v2.')).toBe(true)
    expect(r.json.exp).toBe(Math.floor(A.clock.t / 1000) + 60)
  })

  it('Bearer mobile token authenticates via mobile-jwt (and wins over local-jwt ordering)', async () => {
    const { json } = await A.login()
    const { user } = await A.payload.auth({ headers: new Headers(bearer(json.token)) })
    expect(user?.email).toBe(EMAIL)
    expect((user as any)._strategy).toBe('mobile-jwt')
    const me = await A.call('get', '/users/me', { headers: bearer(json.token) })
    expect(me.json.user?.email).toBe(EMAIL)
  })

  it('local-jwt (plain Payload, same PAYLOAD_SECRET) rejects the mobile token', async () => {
    const { json } = await A.login()
    const { user } = await P.payload.auth({ headers: new Headers(bearer(json.token)) })
    expect(user).toBeNull()
  })

  it('mobile-jwt ignores a Payload login token, and Payload login JWT still works (control)', async () => {
    const pl = await A.call('post', '/users/login', { body: { email: EMAIL, password: PASSWORD } })
    expect(pl.status).toBe(200)
    const ptoken = pl.json.token as string
    const strat = A.payload.config.collections.find((c) => c.slug === 'users')!.auth.strategies!.find((s) => s.name === 'mobile-jwt')!
    const r = await strat.authenticate({ headers: new Headers(bearer(ptoken)), payload: A.payload } as any)
    expect(r.user).toBeNull()
    const { user } = await A.payload.auth({ headers: new Headers(bearer(ptoken)) })
    expect(user?.email).toBe(EMAIL)
    expect((user as any)._strategy).toBe('local-jwt')
  })

  it('mobile token expires with the (injected) clock', async () => {
    const { json } = await A.login()
    A.clock.t += 61_000
    const { user } = await A.payload.auth({ headers: new Headers(bearer(json.token)) })
    expect(user).toBeNull()
  })

  it('tampered access token (one byte of signature flipped) is rejected', async () => {
    const { json } = await A.login()
    const { user } = await A.payload.auth({ headers: new Headers(bearer(flipByte(json.token))) })
    expect(user).toBeNull()
  })
})

describe('b. lockout and generic 401', () => {
  it('wrong password => generic 401 identical to bad/tampered refresh token; 6th failure => Payload locked', async () => {
    const bad = await A.login('nope')
    expect(bad.status).toBe(401)
    expect(bad.json).toEqual(GENERIC_401_BODY)
    const tampered = await A.call('post', '/users/mobile/refresh', { body: { refreshToken: 'v1.AAAA' } })
    expect(tampered.status).toBe(401)
    expect(tampered.text).toBe(bad.text)
    const unknownUser = await A.call('post', '/users/mobile/login', { body: { email: 'nobody@example.com', password: 'x' } })
    expect(unknownUser.text).toBe(bad.text)

    // attempts so far for alice: 1 (bad). Do 3 more => 4, then 5th => locks (maxLoginAttempts 5)
    for (let i = 0; i < 3; i++) await A.login('nope')
    const fifth = await A.login('nope')
    expect(fifth.status).toBe(401)
    const sixth = await A.login('nope')
    expect(sixth.status).toBe(401)
    expect(sixth.json.errors[0].message).toMatch(/locked/i)
    // even the right password is locked out now
    const right = await A.login()
    expect(right.json.errors[0].message).toMatch(/locked/i)
  })
})

describe('c. refresh rotation (fresh server, fresh user)', () => {
  let R: Ctx
  beforeAll(async () => {
    R = await boot({ key: 'refresh', plugin: { accessTokenExpiration: 60, rateLimit: false } })
  })
  afterAll(async () => R.payload.destroy())

  const refresh = (c: Ctx, token: string) => c.call('post', '/users/mobile/refresh', { body: { refreshToken: token } })

  it('rotates; previous within 30s returns current without increment; previous after 30s revokes (reuse); tampered rejected; works after access expiry', async () => {
    const l = await R.login()
    const rt0 = l.json.refreshToken as string
    const sid = (await R.payload.find({ collection: 'mobile-sessions' as any, depth: 0 })).docs[0].id

    // works after access token expired (advance 2h)
    R.clock.t += 2 * 3600 * 1000
    const expired = await R.call('get', '/users/me', { headers: bearer(l.json.token) })
    expect(expired.json.user).toBeFalsy()
    const r1 = await refresh(R, rt0)
    expect(r1.status).toBe(200)
    expect(Object.keys(r1.json).sort()).toEqual(['exp', 'refreshToken', 'refreshedToken', 'user'])
    const rt1 = r1.json.refreshToken as string
    expect(rt1).not.toBe(rt0)
    const me = await R.call('get', '/users/me', { headers: bearer(r1.json.refreshedToken) })
    expect(me.json.user.email).toBe(EMAIL)
    let s: any = await R.payload.findByID({ collection: 'mobile-sessions' as any, id: sid, depth: 0 })
    expect(s.refreshCount).toBe(1)

    // tampered refresh token rejected, session unaffected
    const t = await refresh(R, flipByte(rt1))
    expect(t.status).toBe(401)
    expect(t.json).toEqual(GENERIC_401_BODY)

    // previous token within 30s => current returned, no increment
    R.clock.t += 10_000
    const g = await refresh(R, rt0)
    expect(g.status).toBe(200)
    // tokens are randomized (fresh IV); the grace token carries the same {sid, refreshCount}
    expect(dec(g.json.refreshToken)).toEqual(dec(rt1))
    expect(dec(rt1).refreshCount).toBe(1)
    s = await R.payload.findByID({ collection: 'mobile-sessions' as any, id: sid, depth: 0 })
    expect(s.refreshCount).toBe(1)

    // rotate again (rt1 -> rt2), then rt0 is older than count-1 => revoke
    const r2 = await refresh(R, rt1)
    expect(r2.status).toBe(200)
    const rt2 = r2.json.refreshToken as string
    // previous (rt1) after 30s => revoke reason reuse
    R.clock.t += 31_000
    const replay = await refresh(R, rt1)
    expect(replay.status).toBe(401)
    expect(replay.json).toEqual(GENERIC_401_BODY)
    s = await R.payload.findByID({ collection: 'mobile-sessions' as any, id: sid, depth: 0 })
    expect(s.revokedAt).toBeTruthy()
    expect(s.revokedReason).toBe('reuse')
    // legit holder is also cut off, and revoked session's access token fails
    expect((await refresh(R, rt2)).status).toBe(401)
    const dead = await R.call('get', '/users/me', { headers: bearer(r2.json.refreshedToken) })
    expect(dead.json.user).toBeFalsy()
  })

  it('five parallel refreshes with the same token: exactly one rotation, all succeed', async () => {
    const l = await R.login()
    const rt0 = l.json.refreshToken as string
    const results = await Promise.all([1, 2, 3, 4, 5].map(() => refresh(R, rt0)))
    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200, 200])
    const tokens = new Set(results.map((r) => JSON.stringify(dec(r.json.refreshToken))))
    expect(tokens.size).toBe(1)
    const docs = (await R.payload.find({ collection: 'mobile-sessions' as any, depth: 0, sort: '-createdAt', limit: 1 })).docs
    expect(docs[0].refreshCount).toBe(1)
  })

  it('no token material in mobile-sessions', async () => {
    const fields = R.payload.config.collections.find((c) => c.slug === 'mobile-sessions')!.fields.map((f: any) => f.name)
    expect(fields.some((n: string) => /token|hash/i.test(n))).toBe(false)
    const docs = (await R.payload.find({ collection: 'mobile-sessions' as any, depth: 0 })).docs
    expect(JSON.stringify(docs)).not.toMatch(/v[12]\.|eyJ/)
  })
})

describe('d. database transactions', () => {
  it('the adapter gives a transaction exactly when expected (default config)', async () => {
    const id = await A.payload.db.beginTransaction()
    // eslint-disable-next-line no-console
    console.log(`[note] ${TEST_DB} default beginTransaction() => ${id === null ? 'null (no transaction)' : 'id ' + String(id)}`)
    if (id) await A.payload.db.rollbackTransaction(id)
    expect(id !== null).toBe(expectsTransactions())
  })
})

describe('decideRefresh (pure)', () => {
  const s = { refreshCount: 3, refreshedAt: 1000, expiresAt: 10_000_000, revokedAt: null }
  it('table', () => {
    expect(decideRefresh(s, 3, 2000, 30000)).toBe('rotate')
    expect(decideRefresh(s, 2, 2000, 30000)).toBe('grace')
    expect(decideRefresh(s, 2, 1000 + 30000, 30000)).toBe('revoke')
    expect(decideRefresh(s, 1, 2000, 30000)).toBe('revoke')
    expect(decideRefresh(s, 4, 2000, 30000)).toBe('revoke')
    expect(decideRefresh({ ...s, revokedAt: 5 }, 3, 2000, 30000)).toBe('reject')
    expect(decideRefresh(s, 3, 10_000_000, 30000)).toBe('reject')
    expect(decideRefresh(null, 3, 2000, 30000)).toBe('reject')
  })
})

describe('config merge', () => {
  it('preserves existing cors, strategies, endpoints, hooks', async () => {
    const { mobileAuth } = await import('../src/index.js')
    const strat = { name: 'custom', authenticate: async () => ({ user: null }) }
    const out: any = mobileAuth()({
      cors: ['https://a.example'],
      collections: [{ slug: 'users', auth: { strategies: [strat], useAPIKey: true }, endpoints: [{ path: '/x', method: 'get', handler: () => new Response('x') }], hooks: { afterRead: [() => {}] }, fields: [] }],
    } as any)
    const u = out.collections.find((c: any) => c.slug === 'users')
    expect(u.auth.useAPIKey).toBe(true)
    expect(u.auth.strategies.map((s: any) => s.name)).toEqual(['custom', 'mobile-jwt'])
    expect(u.endpoints.length).toBe(6)
    expect(u.hooks.afterRead.length).toBe(1)
    expect(out.cors.origins).toContain('https://a.example')
    expect(out.cors.origins).toContain('capacitor://localhost')
    // auth: true and undefined strategies
    const o2: any = mobileAuth()({ collections: [{ slug: 'users', auth: true, fields: [] }] } as any)
    expect(o2.collections[0].auth.strategies.length).toBe(1)
    expect(o2.cors.headers).toContain('Authorization')
  })
})
