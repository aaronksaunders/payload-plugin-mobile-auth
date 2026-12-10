import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { bearer, boot, createUser, EMAIL, EMAIL_B, loginAs, PASSWORD, sessionsOf, type Ctx } from './helpers.js'
import { GENERIC_401_BODY } from '../src/errors.js'
import { mobileAuth, MemoryRateLimitStore } from '../src/index.js'

const keys: Ctx[] = []
const up = async (o: Parameters<typeof boot>[0]) => {
  const c = await boot(o)
  keys.push(c)
  return c
}
afterAll(async () => {
  for (const c of keys) await c.payload.destroy()
})

let F: Ctx
let B: { token: string; refreshToken: string; id: any }
beforeAll(async () => {
  F = await up({ key: 'features', plugin: { rateLimit: false } })
  await createUser(F, EMAIL_B)
})

const generic = (r: { status: number; text: string }) => {
  expect(r.status).toBe(401)
  expect(r.text).toBe(JSON.stringify(GENERIC_401_BODY))
}

describe('logout', () => {
  it('revokes only the caller session (reason logout) and its access token stops working', async () => {
    const a = (await F.login()).json
    const b = (await F.login()).json
    const sidA = (await sessionsOf(F)).at(-2)!.id
    const sidB = (await sessionsOf(F)).at(-1)!.id
    const r = await F.call('post', '/users/mobile/logout', { headers: bearer(a.token) })
    expect(r.status).toBe(200)
    const docs = await sessionsOf(F)
    const sa = docs.find((d) => d.id === sidA), sb = docs.find((d) => d.id === sidB)
    expect(sa.revokedAt).toBeTruthy()
    expect(sa.revokedReason).toBe('logout')
    expect(sb.revokedAt).toBeFalsy()
    expect((await F.call('get', '/users/me', { headers: bearer(a.token) })).json.user).toBeNull()
    expect((await F.call('get', '/users/me', { headers: bearer(b.token) })).json.user?.email).toBe(EMAIL)
    // the refresh token of the logged-out session is dead too (generic 401)
    generic(await F.call('post', '/users/mobile/refresh', { body: { refreshToken: a.refreshToken } }))
  })

  it('?allSessions=true revokes all of the user mobile sessions but not other users', async () => {
    const bob = (await loginAs(F, EMAIL_B)).json
    const a1 = (await F.login()).json
    await F.login()
    const r = await F.call('post', '/users/mobile/logout?allSessions=true', { headers: bearer(a1.token) })
    expect(r.status).toBe(200)
    const docs = await sessionsOf(F)
    const alice = docs.filter((d) => String(d.user.value) !== String(bob.user.id))
    expect(alice.length).toBeGreaterThan(0)
    expect(alice.every((d) => d.revokedAt)).toBe(true)
    const bobs = docs.filter((d) => String(d.user.value) === String(bob.user.id))
    expect(bobs.every((d) => !d.revokedAt)).toBe(true)
  })

  it('unauthenticated, garbage token, and Payload (local-jwt) token all get the generic 401', async () => {
    generic(await F.call('post', '/users/mobile/logout'))
    generic(await F.call('post', '/users/mobile/logout', { headers: bearer('nope') }))
    const pl = await F.call('post', '/users/login', { body: { email: EMAIL, password: PASSWORD } })
    generic(await F.call('post', '/users/mobile/logout', { headers: bearer(pl.json.token) }))
  })
})

describe('sessions list and revoke', () => {
  it('lists active sessions with spec fields, current flag, and no token material', async () => {
    const a = (await F.login()).json
    const b = (await F.login()).json
    const r = await F.call('get', '/users/mobile/sessions', { headers: bearer(b.token) })
    expect(r.status).toBe(200)
    const list = r.json.sessions as any[]
    expect(list.filter((s) => s.current).length).toBe(1)
    const cur = list.find((s) => s.current)!
    expect(cur.label).toBe('iPhone test')
    expect(cur.platform).toBe('ios')
    expect(Object.keys(cur).sort()).toEqual(['appVersion', 'createdAt', 'current', 'deviceModel', 'expiresAt', 'id', 'label', 'osVersion', 'platform', 'refreshedAt'])
    expect(r.text).not.toContain(a.refreshToken)
    expect(r.text).not.toContain(b.refreshToken)
    expect(r.text).not.toContain(b.token)
    expect(r.text).not.toMatch(/v1\.[A-Za-z0-9_-]{20,}/)
  })

  it('excludes revoked and expired sessions', async () => {
    const x = (await F.login()).json
    const all = await sessionsOf(F)
    const mine = all.filter((d) => String(d.user.value) === String(x.user.id))
    const expired = mine[0]
    await F.payload.update({ collection: 'mobile-sessions' as never, id: expired.id, data: { expiresAt: new Date(F.clock.t - 1000).toISOString() } as never, overrideAccess: true })
    const revoked = mine[1]
    await F.payload.update({ collection: 'mobile-sessions' as never, id: revoked.id, data: { revokedAt: new Date(F.clock.t).toISOString(), revokedReason: 'admin' } as never, overrideAccess: true })
    const r = await F.call('get', '/users/mobile/sessions', { headers: bearer(x.token) })
    expect(r.status, r.text).toBe(200)
    const ids = r.json.sessions.map((s: any) => s.id)
    expect(ids).not.toContain(expired.id)
    expect(ids).not.toContain(revoked.id)
    expect(r.status).toBe(200)
  })

  it('user A cannot list or revoke user B sessions; foreign and unknown ids give the same 404', async () => {
    const a = (await F.login()).json
    const b = (await loginAs(F, EMAIL_B)).json
    const bSid = (await sessionsOf(F)).filter((d) => String(d.user.value) === String(b.user.id)).at(-1)!.id
    const list = await F.call('get', '/users/mobile/sessions', { headers: bearer(a.token) })
    expect(list.json.sessions.map((s: any) => s.id)).not.toContain(bSid)
    const foreign = await F.call('delete', `/users/mobile/sessions/${bSid}`, { headers: bearer(a.token) })
    const unknown = await F.call('delete', '/users/mobile/sessions/999999', { headers: bearer(a.token) })
    expect(foreign.status).toBe(404)
    expect(unknown.status).toBe(404)
    expect(foreign.text).toBe(unknown.text)
    expect((await sessionsOf(F, { id: { equals: bSid } }))[0].revokedAt).toBeFalsy()
  })

  it('DELETE own session revokes with reason user; unauthenticated is generic 401', async () => {
    const a = (await F.login()).json
    const other = (await F.login()).json
    const sid = (await F.call('get', '/users/mobile/sessions', { headers: bearer(a.token) })).json.sessions.find((s: any) => s.current).id
    // revoke the OTHER device's session from device a
    const otherSid = (await F.call('get', '/users/mobile/sessions', { headers: bearer(other.token) })).json.sessions.find((s: any) => s.current).id
    const r = await F.call('delete', `/users/mobile/sessions/${otherSid}`, { headers: bearer(a.token) })
    expect(r.status).toBe(200)
    const doc = (await sessionsOf(F, { id: { equals: otherSid } }))[0]
    expect(doc.revokedReason).toBe('user')
    expect((await sessionsOf(F, { id: { equals: sid } }))[0].revokedAt).toBeFalsy()
    expect((await F.call('get', '/users/me', { headers: bearer(other.token) })).json.user).toBeNull()
    generic(await F.call('delete', `/users/mobile/sessions/${sid}`))
    generic(await F.call('get', '/users/mobile/sessions'))
  })
})

describe('rate limiting', () => {
  it('429 with Retry-After after max on login, per IP, separate per endpoint, resets after window', async () => {
    const R = await up({ key: 'rl', plugin: { rateLimit: { max: 3, windowMs: 60000, trustProxy: true } } })
    const ip = { 'x-forwarded-for': '1.2.3.4, 9.9.9.9' }
    for (let i = 0; i < 3; i++) expect((await loginAs(R, EMAIL, 'wrong-password-' + i, ip)).status).toBe(401)
    const blocked = await R.call('post', '/users/mobile/login', { body: { email: EMAIL, password: PASSWORD }, headers: ip })
    expect(blocked.status).toBe(429)
    const retry = await fetchRetry(R, ip)
    expect(Number(retry)).toBeGreaterThan(0)
    expect(Number(retry)).toBeLessThanOrEqual(60)
    // other IP is unaffected; the XFF first hop is the key (spoofing a later hop changes nothing)
    expect((await loginAs(R, EMAIL, PASSWORD, { 'x-forwarded-for': '5.6.7.8' })).status).toBe(200)
    expect((await loginAs(R, EMAIL, PASSWORD, { 'x-forwarded-for': '1.2.3.4, 7.7.7.7' })).status).toBe(429)
    // refresh has its own counter for the same IP
    expect((await R.call('post', '/users/mobile/refresh', { body: { refreshToken: 'x' }, headers: ip })).status).toBe(401)
    for (let i = 0; i < 2; i++) await R.call('post', '/users/mobile/refresh', { body: { refreshToken: 'x' }, headers: ip })
    expect((await R.call('post', '/users/mobile/refresh', { body: { refreshToken: 'x' }, headers: ip })).status).toBe(429)
    R.clock.t += 61_000
    expect((await loginAs(R, EMAIL, PASSWORD, ip)).status).toBe(200)
  })

  it('default is 10 per minute; false disables; a custom store is used', async () => {
    const D = await up({ key: 'rl-default', plugin: { rateLimit: { trustProxy: true } } })
    const ip = { 'x-forwarded-for': '2.2.2.2' }
    const statuses: number[] = []
    for (let i = 0; i < 11; i++) statuses.push((await D.call('post', '/users/mobile/refresh', { body: { refreshToken: 'x' }, headers: ip })).status)
    expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true)
    expect(statuses[10]).toBe(429)
    for (let i = 0; i < 15; i++) expect((await F.call('post', '/users/mobile/refresh', { body: { refreshToken: 'x' }, headers: ip })).status).toBe(401)
    const seen: string[] = []
    const store = { hit: async (k: string) => (seen.push(k), { count: 99, resetAt: F.clock.t + 5000 }) }
    const S = await up({ key: 'rl-store', plugin: { rateLimit: { store, trustProxy: true } } })
    const r = await S.call('post', '/users/mobile/refresh', { body: { refreshToken: 'x' }, headers: ip })
    expect(r.status).toBe(429)
    expect(seen).toEqual(['refresh:2.2.2.2'])
    expect(await new MemoryRateLimitStore(() => 0).hit('k', 10)).toEqual({ count: 1, resetAt: 10 })
  })
})
async function fetchRetry(R: Ctx, ip: Record<string, string>) {
  const { handleEndpoints } = await import('payload')
  const res = await handleEndpoints({
    config: R.config,
    request: new Request('http://localhost:3000/api/users/mobile/login', { method: 'POST', headers: { 'content-type': 'application/json', ...ip }, body: '{}' }),
    payloadInstanceCacheKey: 'rl',
  } as any)
  expect(res.status).toBe(429)
  return res.headers.get('Retry-After')
}

describe('password and delete hooks', () => {
  it('payload.update with password revokes all of the user mobile sessions (reason password-change)', async () => {
    const H = await up({ key: 'hooks1', plugin: { rateLimit: false } })
    const a = (await H.login()).json
    await H.login()
    const other = await createUser(H, 'carol@example.com')
    await loginAs(H, 'carol@example.com')
    await H.payload.update({ collection: 'users', id: a.user.id, data: { password: 'a-brand-new-password' } })
    const docs = await sessionsOf(H)
    const mine = docs.filter((d) => String(d.user.value) === String(a.user.id))
    expect(mine.length).toBe(2)
    expect(mine.every((d) => d.revokedAt && d.revokedReason === 'password-change')).toBe(true)
    expect(docs.filter((d) => String(d.user.value) === String(other.id)).every((d) => !d.revokedAt)).toBe(true)
    // update without a password does not revoke
    const c = (await loginAs(H, EMAIL, 'a-brand-new-password')).json
    await H.payload.update({ collection: 'users', id: c.user.id, data: { email: 'alice2@example.com' } })
    expect((await sessionsOf(H, { id: { equals: (await sessionsOf(H)).at(-1)!.id } }))[0].revokedAt).toBeFalsy()
  })

  it('password change made through mobile-jwt keeps the calling session and revokes the rest', async () => {
    const H = await up({ key: 'hooks2', plugin: { rateLimit: false } })
    const a = (await H.login()).json
    const b = (await H.login()).json
    const r = await H.call('patch', `/users/${a.user.id}`, { body: { password: 'another-new-password' }, headers: bearer(a.token) })
    expect(r.status).toBe(200)
    const docs = await sessionsOf(H)
    expect(docs.length).toBe(2)
    expect(docs[0].revokedAt).toBeFalsy()
    expect(docs[1].revokedAt).toBeTruthy()
    expect(docs[1].revokedReason).toBe('password-change')
    expect((await H.call('get', '/users/me', { headers: bearer(a.token) })).json.user?.email).toBe(EMAIL)
    expect((await H.call('get', '/users/me', { headers: bearer(b.token) })).json.user).toBeNull()
  })

  it('reset-password flow (forgotPassword -> resetPassword) revokes all sessions', async () => {
    const H = await up({ key: 'hooks3', plugin: { rateLimit: false } })
    await H.login()
    await H.login()
    const token = await H.payload.forgotPassword({ collection: 'users', data: { email: EMAIL }, disableEmail: true })
    expect(typeof token).toBe('string')
    expect((await sessionsOf(H)).every((d) => !d.revokedAt)).toBe(true) // forgot alone changes nothing
    await H.payload.resetPassword({ collection: 'users', data: { token: token as string, password: 'reset-password-123' }, overrideAccess: true })
    const docs = await sessionsOf(H)
    expect(docs.length).toBe(2)
    expect(docs.every((d) => d.revokedAt && d.revokedReason === 'password-change')).toBe(true)
  })

  it('revokeOnPasswordChange:false leaves sessions alone', async () => {
    const H = await up({ key: 'hooks4', plugin: { rateLimit: false, revokeOnPasswordChange: false } })
    const a = (await H.login()).json
    await H.payload.update({ collection: 'users', id: a.user.id, data: { password: 'yet-another-password' } })
    const token = await H.payload.forgotPassword({ collection: 'users', data: { email: EMAIL }, disableEmail: true })
    await H.payload.resetPassword({ collection: 'users', data: { token: token as string, password: 'reset-password-456' }, overrideAccess: true })
    expect((await sessionsOf(H)).every((d) => !d.revokedAt)).toBe(true)
  })

  it('deleting a user deletes only that user mobile sessions', async () => {
    const H = await up({ key: 'hooks5', plugin: { rateLimit: false } })
    const a = (await H.login()).json
    await H.login()
    await createUser(H, EMAIL_B)
    await loginAs(H, EMAIL_B)
    await H.payload.delete({ collection: 'users', id: a.user.id })
    const docs = await sessionsOf(H)
    expect(docs.length).toBe(1)
    expect(String(docs[0].user.value)).not.toBe(String(a.user.id))
  })
})

describe('admin list: status column and bulk revoke endpoint', () => {
  it('status is Active / Revoked / Expired; columns configured', async () => {
    const H = await up({ key: 'admin1', plugin: { rateLimit: false } })
    await H.login()
    await H.login()
    await H.login()
    const docs = await sessionsOf(H)
    await H.payload.update({ collection: 'mobile-sessions' as never, id: docs[0].id, data: { revokedAt: new Date(H.clock.t).toISOString(), revokedReason: 'admin' } as never })
    await H.payload.update({ collection: 'mobile-sessions' as never, id: docs[1].id, data: { expiresAt: new Date(H.clock.t - 1).toISOString() } as never })
    const after = await sessionsOf(H)
    expect(after.map((d) => d.status)).toEqual(['Revoked', 'Expired', 'Active'])
    const col = H.payload.config.collections.find((c) => c.slug === 'mobile-sessions')!
    expect(col.admin.defaultColumns).toEqual(['user', 'label', 'platform', 'createdAt', 'refreshedAt', 'status', 'revokedReason'])
    expect(JSON.stringify(col.admin.components)).toContain('RevokeSelectedButton')
  })

  it('POST /mobile-sessions/revoke: admin only; sets revokedAt + reason admin', async () => {
    const H = await up({ key: 'admin2', plugin: { rateLimit: false } })
    const m = (await H.login()).json
    await H.login()
    const ids = (await sessionsOf(H)).map((d) => d.id)
    const adminTok = (await H.call('post', '/users/login', { body: { email: EMAIL, password: PASSWORD } })).json.token
    expect((await H.call('post', '/mobile-sessions/revoke', { body: { ids } })).status).toBe(403)
    expect((await H.call('post', '/mobile-sessions/revoke', { body: { ids }, headers: bearer(m.token) })).status).toBe(403)
    expect((await sessionsOf(H)).every((d) => !d.revokedAt)).toBe(true)
    expect((await H.call('post', '/mobile-sessions/revoke', { body: { ids: [] }, headers: bearer(adminTok) })).status).toBe(400)
    const r = await H.call('post', '/mobile-sessions/revoke', { body: { ids: [ids[0]] }, headers: bearer(adminTok) })
    expect(r.status).toBe(200)
    expect(r.json.revoked).toBe(1)
    const docs = await sessionsOf(H)
    expect(docs[0].revokedReason).toBe('admin')
    expect(docs[0].revokedAt).toBeTruthy()
    expect(docs[1].revokedAt).toBeFalsy()
    expect((await H.call('get', '/users/me', { headers: bearer(m.token) })).json.user).toBeNull()
    // a refresh of a revoked session fails with the generic 401
    generic(await H.call('post', '/users/mobile/refresh', { body: { refreshToken: m.refreshToken } }))
  })
})

describe('cors merge', () => {
  const run = (cors: any) => (mobileAuth()({ cors, collections: [{ slug: 'users', auth: true, fields: [] }] } as any) as any).cors
  const DEFAULTS = ['capacitor://localhost', 'http://localhost', 'https://localhost', 'ionic://localhost']
  it('undefined -> defaults + Authorization', () => {
    const c = run(undefined)
    expect([...c.origins].sort()).toEqual(DEFAULTS.sort())
    expect(c.headers).toContain('Authorization')
  })
  it('string[] -> merged, deduped, Authorization added', () => {
    const c = run(['https://app.example', 'http://localhost'])
    expect(c.origins).toContain('https://app.example')
    expect(c.origins.filter((o: string) => o === 'http://localhost').length).toBe(1)
    for (const o of DEFAULTS) expect(c.origins).toContain(o)
    expect(c.headers).toContain('Authorization')
  })
  it('{origins, headers} -> merged, existing headers and extra keys kept', () => {
    const c = run({ origins: ['https://a'], headers: ['X-Custom'] })
    expect(c.origins).toContain('https://a')
    expect(c.origins).toContain('capacitor://localhost')
    expect(c.headers).toEqual(['X-Custom', 'Authorization'])
  })
  it('does not add Authorization twice (case-insensitive)', () => {
    expect(run({ origins: [], headers: ['authorization', 'X-A'] }).headers).toEqual(['authorization', 'X-A'])
    expect(run({ origins: [], headers: ['Authorization'] }).headers).toEqual(['Authorization'])
  })
  it("'*' is left alone and warned via payload.logger on init", async () => {
    const out: any = mobileAuth()({ cors: '*', collections: [{ slug: 'users', auth: true, fields: [] }] } as any)
    expect(out.cors).toBe('*')
    const warns: string[] = []
    await out.onInit({ config: { cors: '*' }, logger: { warn: (m: string) => warns.push(m) } })
    expect(warns.length).toBe(1)
    expect(warns[0]).toContain('cors')
  })
  it('existing onInit still runs', async () => {
    let ran = false
    const out: any = mobileAuth()({ onInit: async () => { ran = true }, collections: [{ slug: 'users', auth: true, fields: [] }] } as any)
    await out.onInit({ config: { cors: out.cors }, logger: { warn() {} } })
    expect(ran).toBe(true)
  })
})

describe('checkSessionOnEachRequest', () => {
  it('true (default): a revoked session access token is rejected immediately', async () => {
    const H = await up({ key: 'chk-true', plugin: { rateLimit: false, checkSessionOnEachRequest: true } })
    const a = (await H.login()).json
    expect((await H.call('get', '/users/me', { headers: bearer(a.token) })).json.user?.email).toBe(EMAIL)
    await H.payload.update({ collection: 'mobile-sessions' as never, id: (await sessionsOf(H))[0].id, data: { revokedAt: new Date(H.clock.t).toISOString(), revokedReason: 'admin' } as never })
    expect((await H.call('get', '/users/me', { headers: bearer(a.token) })).json.user).toBeNull()
  })
  it('false: revoked session access token is accepted until exp, then rejected', async () => {
    const H = await up({ key: 'chk-false', plugin: { rateLimit: false, checkSessionOnEachRequest: false, accessTokenExpiration: 60 } })
    const a = (await H.login()).json
    await H.payload.update({ collection: 'mobile-sessions' as never, id: (await sessionsOf(H))[0].id, data: { revokedAt: new Date(H.clock.t).toISOString(), revokedReason: 'admin' } as never })
    expect((await H.call('get', '/users/me', { headers: bearer(a.token) })).json.user?.email).toBe(EMAIL)
    H.clock.t += 61_000
    expect((await H.call('get', '/users/me', { headers: bearer(a.token) })).json.user).toBeNull()
    // but the refresh token is dead right away
    generic(await H.call('post', '/users/mobile/refresh', { body: { refreshToken: a.refreshToken } }))
  })
})

describe('Payload session left by payload.login', () => {
  it('user.sessions does not grow across repeated mobile logins, and other Payload sessions are kept', async () => {
    const S = await up({ key: 'orphan-sessions', plugin: { rateLimit: false } })
    const userId = (await S.payload.find({ collection: 'users', depth: 0 })).docs[0]!.id
    const read = async () => ((await S.payload.findByID({ collection: 'users', id: userId, depth: 0, overrideAccess: true, showHiddenFields: true } as any)) as any).sessions ?? []
    // a genuine Payload (web/admin) session must survive
    await S.payload.login({ collection: 'users', data: { email: EMAIL, password: PASSWORD } })
    const before = (await read()).length
    expect(before).toBe(1)
    for (let i = 0; i < 5; i++) expect((await S.login()).status).toBe(200)
    expect((await read()).length).toBe(before)
  })
})
