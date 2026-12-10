import { afterAll, describe, expect, it } from 'vitest'
import { encryptRefreshToken, decryptRefreshToken } from '../src/crypto/refreshToken.js'
import { deriveKeys } from '../src/crypto/keys.js'
import { bearer, boot, createUser, EMAIL, EMAIL_B, SECRET, flipByte, loginAs, PASSWORD, sessionsOf, type Ctx } from './helpers.js'
import { GENERIC_401_BODY } from '../src/errors.js'
import { changeSessionId, clearBindingIds, prepareIdReuse } from './db.js'

const ctxs: Ctx[] = []
const up = async (o: Parameters<typeof boot>[0]) => {
  const c = await boot(o)
  ctxs.push(c)
  return c
}
afterAll(async () => {
  for (const c of ctxs) await c.payload.destroy()
})
const generic = (r: { status: number; text: string }) => {
  expect(r.status).toBe(401)
  expect(r.text).toBe(JSON.stringify(GENERIC_401_BODY))
}

describe('logout with a refresh token', () => {
  it('logout with an expired access token + refresh token in body revokes the session; the refresh token then gets 401', async () => {
    const H = await up({ key: 'hd-logout', plugin: { rateLimit: false } })
    const a = (await H.login()).json
    H.clock.t += 16 * 60_000 // access token expired
    expect((await H.call('post', '/users/mobile/logout', { headers: bearer(a.token) })).status).toBe(401)
    expect((await sessionsOf(H))[0].revokedAt).toBeFalsy()
    const r = await H.call('post', '/users/mobile/logout', { body: { refreshToken: a.refreshToken }, headers: bearer(a.token) })
    expect(r.status).toBe(200)
    const s = (await sessionsOf(H))[0]
    expect(s.revokedAt).toBeTruthy()
    expect(s.revokedReason).toBe('logout')
    generic(await H.call('post', '/users/mobile/refresh', { body: { refreshToken: a.refreshToken } }))
  })

  it('logout with a tampered refresh token gives the byte-identical generic 401 and revokes nothing', async () => {
    const H = await up({ key: 'hd-logout2', plugin: { rateLimit: false } })
    const a = (await H.login()).json
    generic(await H.call('post', '/users/mobile/logout', { body: { refreshToken: flipByte(a.refreshToken) } }))
    generic(await H.call('post', '/users/mobile/logout', { body: { refreshToken: flipByte(a.refreshToken) }, headers: bearer(a.token) }))
    expect((await sessionsOf(H))[0].revokedAt).toBeFalsy()
  })

  it('?allSessions=true still needs a valid Bearer', async () => {
    const H = await up({ key: 'hd-logout3', plugin: { rateLimit: false } })
    const a = (await H.login()).json
    generic(await H.call('post', '/users/mobile/logout?allSessions=true', { body: { refreshToken: a.refreshToken } }))
    expect((await sessionsOf(H))[0].revokedAt).toBeFalsy()
  })
})

describe('rate limit client identity', () => {
  it('default: varying X-Forwarded-For does not bypass the limit', async () => {
    const R = await up({ key: 'hd-rl1', plugin: { rateLimit: { max: 3, windowMs: 60000 } } })
    const st: number[] = []
    for (let i = 0; i < 5; i++) st.push((await loginAs(R, EMAIL, 'wrong-' + i, { 'x-forwarded-for': `10.0.0.${i}` })).status)
    expect(st).toEqual([401, 401, 401, 429, 429])
  })

  it('default: bad logins for one email do not block another user', async () => {
    const R = await up({ key: 'hd-rl5', plugin: {} })
    for (let i = 0; i < 12; i++) await loginAs(R, 'attacker@x.com', 'wrong', { 'x-forwarded-for': '9.9.9.9' })
    expect((await loginAs(R, 'attacker@x.com', 'wrong')).status).toBe(429)
    expect((await loginAs(R, EMAIL, PASSWORD)).status).toBe(200)
  })

  it('trustProxy:true keys by the header', async () => {
    const R = await up({ key: 'hd-rl2', plugin: { rateLimit: { max: 2, windowMs: 60000, trustProxy: true } } })
    for (let i = 0; i < 2; i++) expect((await loginAs(R, EMAIL, 'wrong', { 'x-forwarded-for': '1.1.1.1' })).status).toBe(401)
    expect((await loginAs(R, EMAIL, 'wrong', { 'x-forwarded-for': '1.1.1.1' })).status).toBe(429)
    expect((await loginAs(R, EMAIL, PASSWORD, { 'x-forwarded-for': '2.2.2.2' })).status).toBe(200)
  })

  it('refresh with valid tokens is keyed per session, not per IP', async () => {
    const seen: string[] = []
    const store = { hit: async (k: string) => (seen.push(k), { count: 1, resetAt: Date.now() + 1000 }) }
    const R = await up({ key: 'hd-rl3', plugin: { rateLimit: { store } } })
    const a = (await R.login()).json
    const b = (await R.login()).json
    await R.call('post', '/users/mobile/refresh', { body: { refreshToken: a.refreshToken } })
    await R.call('post', '/users/mobile/refresh', { body: { refreshToken: b.refreshToken } })
    await R.call('post', '/users/mobile/refresh', { body: { refreshToken: 'garbage' } })
    const refreshKeys = seen.filter((k) => k.startsWith('refresh:'))
    expect(refreshKeys[0]).toMatch(/^refresh:sid:/)
    expect(refreshKeys[1]).toMatch(/^refresh:sid:/)
    expect(refreshKeys[0]).not.toBe(refreshKeys[1])
    expect(refreshKeys[2]).toBe('refresh:direct')
  })

  it('logout is rate limited', async () => {
    const R = await up({ key: 'hd-rl4', plugin: { rateLimit: { max: 2, windowMs: 60000 } } })
    const st: number[] = []
    for (let i = 0; i < 3; i++) st.push((await R.call('post', '/users/mobile/logout', { body: { refreshToken: 'x' } })).status)
    expect(st).toEqual([401, 401, 429])
  })
})

describe('sessions collection is read-only for updates', () => {
  it('admin PATCH cannot clear revokedAt or change refreshCount; bulk revoke still works', async () => {
    const H = await up({ key: 'hd-ro', plugin: { rateLimit: false } })
    await H.login()
    const id = (await sessionsOf(H))[0].id
    const adminTok = (await H.call('post', '/users/login', { body: { email: EMAIL, password: PASSWORD } })).json.token
    await H.call('post', '/mobile-sessions/revoke', { body: { ids: [id] }, headers: bearer(adminTok) })
    const before = (await sessionsOf(H))[0]
    expect(before.revokedAt).toBeTruthy()
    await H.call('patch', `/mobile-sessions/${id}`, { body: { revokedAt: null, revokedReason: null, refreshCount: 99 }, headers: bearer(adminTok) })
    const after = (await sessionsOf(H))[0]
    expect(after.revokedAt).toBe(before.revokedAt)
    expect(after.revokedReason).toBe('admin')
    expect(after.refreshCount).toBe(before.refreshCount)
  })
})

describe('login response', () => {
  it('has no _strategy and no sessions', async () => {
    const H = await up({ key: 'hd-login', plugin: { rateLimit: false } })
    const r = await H.login()
    expect(r.status).toBe(200)
    expect(r.json.user._strategy).toBeUndefined()
    expect(r.json.user.sessions).toBeUndefined()
    expect(r.text).not.toContain('_strategy')
  })
})

describe('refresh token is bound to its session row', () => {
  const keys = deriveKeys(SECRET)
  const gen = generic

  it('replay of a deleted session\'s token never reaches another user that reuses the id', async () => {
    const H = await up({ key: 'hd-bind1', plugin: { rateLimit: false } })
    await createUser(H, EMAIL_B)
    const a = (await H.login()).json
    const aSid = String((await sessionsOf(H))[0].id)
    await H.payload.delete({ collection: 'mobile-sessions' as never, id: aSid, overrideAccess: true })
    await prepareIdReuse(H.payload, aSid)
    const b = (await loginAs(H, EMAIL_B)).json
    const rows = await sessionsOf(H)
    expect(rows.length).toBe(1)
    let bToken = b.refreshToken as string
    if (String(rows[0].id) !== aSid) {
      // adapter did not reuse the id: force the collision the attack relies on, and re-issue B's token for the new id
      await changeSessionId(H.payload, rows[0].id, aSid)
      bToken = encryptRefreshToken(keys.refresh, { ...decryptRefreshToken(keys.refresh, bToken)!, sid: aSid })
    }
    const row = (await sessionsOf(H))[0]
    expect(String(row.id)).toBe(aSid)
    gen(await H.call('post', '/users/mobile/refresh', { body: { refreshToken: a.refreshToken } }))
    gen(await H.call('post', '/users/mobile/logout', { body: { refreshToken: a.refreshToken } }))
    const after = (await sessionsOf(H))[0]
    expect(after.revokedAt).toBeFalsy()
    expect(after.refreshCount).toBe(0)
    // B's own token still works
    expect((await H.call('post', '/users/mobile/refresh', { body: { refreshToken: bToken } })).status).toBe(200)
  })

  it('a token with the right key but a wrong binding gets 401 and the session is not revoked', async () => {
    const H = await up({ key: 'hd-bind2', plugin: { rateLimit: false } })
    const a = (await H.login()).json
    const p = decryptRefreshToken(keys.refresh, a.refreshToken)!
    for (const bad of [{ b: '0'.repeat(32) }, { u: '999' }, { c: 'other' }]) {
      gen(await H.call('post', '/users/mobile/refresh', { body: { refreshToken: encryptRefreshToken(keys.refresh, { ...p, ...bad }) } }))
    }
    const s = (await sessionsOf(H))[0]
    expect(s.revokedAt).toBeFalsy()
    expect(s.refreshCount).toBe(0)
    expect((await H.call('post', '/users/mobile/refresh', { body: { refreshToken: a.refreshToken } })).status).toBe(200)
  })

  it('sessions without a bindingId are refused; v1 tokens are rejected', async () => {
    const H = await up({ key: 'hd-bind3', plugin: { rateLimit: false } })
    const a = (await H.login()).json
    gen(await H.call('post', '/users/mobile/refresh', { body: { refreshToken: 'v1.' + a.refreshToken.slice(3) } }))
    await clearBindingIds(H.payload)
    gen(await H.call('post', '/users/mobile/refresh', { body: { refreshToken: a.refreshToken } }))
    expect((await sessionsOf(H))[0].revokedAt).toBeFalsy()
  })

  it('bindingId never appears in REST responses for an admin', async () => {
    const H = await up({ key: 'hd-bind4', plugin: { rateLimit: false } })
    await H.login()
    const bindingId = (await sessionsOf(H))[0].bindingId as string
    expect(bindingId).toMatch(/^[0-9a-f]{32}$/)
    // an admin-like user: sessions access allows users.collection === admin.user ('users')
    const login = await H.call('post', '/users/login', { body: { email: EMAIL, password: PASSWORD } })
    expect(login.status).toBe(200)
    const list = await H.call('get', '/mobile-sessions', { headers: { authorization: `JWT ${login.json.token}` } })
    expect(list.status).toBe(200)
    expect(list.json.docs.length).toBe(1)
    expect(list.text).not.toContain(bindingId)
    expect(list.text).not.toContain('bindingId')
    const one = await H.call('get', `/mobile-sessions/${list.json.docs[0].id}`, { headers: { authorization: `JWT ${login.json.token}` } })
    expect(one.text).not.toContain(bindingId)
  })
})

describe('logout rate limit key', () => {
  it('anonymous logout flood does not block a Bearer-only logout', async () => {
    const H = await up({ key: 'hd-rl-logout', plugin: { rateLimit: { max: 10, windowMs: 60000 } } })
    const a = (await H.login()).json
    for (let i = 0; i < 12; i++) await H.call('post', '/users/mobile/logout', { body: {} })
    expect((await H.call('post', '/users/mobile/logout', { body: {} })).status).toBe(429)
    const r = await H.call('post', '/users/mobile/logout', { headers: bearer(a.token) })
    expect(r.status).toBe(200)
    expect((await sessionsOf(H))[0].revokedAt).toBeTruthy()
  })
})
