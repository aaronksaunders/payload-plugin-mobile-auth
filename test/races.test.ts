/**
 * Races on one session row: revocation against an in-flight rotation, and rotation against rotation from
 * server processes that do not share the in-process lock.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { deriveKeys } from '../src/crypto/keys.js'
import { decryptRefreshToken } from '../src/crypto/refreshToken.js'
import { resolveOptions } from '../src/options.js'
import { bearer, boot, EMAIL, PASSWORD, SECRET, sessionsOf, type Ctx } from './helpers.js'

let T: Ctx
beforeAll(async () => {
  T = await boot({ key: 'races', plugin: { rateLimit: false } })
})
afterAll(async () => {
  await T?.payload.destroy()
})

describe('revocation that lands while a refresh is rotating', () => {
  const revokers: Array<[string, (login: any, id: string | number) => Promise<{ status: number }>]> = [
    ['logout', (l) => T.call('post', '/users/mobile/logout', { body: { refreshToken: l.refreshToken } })],
    ['logout of all sessions', (l) => T.call('post', '/users/mobile/logout?allSessions=true', { headers: bearer(l.token) })],
    [
      'admin revoke',
      async (_l, id) => {
        const admin = (await T.call('post', '/users/login', { body: { email: EMAIL, password: PASSWORD } })).json.token
        return T.call('post', '/mobile-sessions/revoke', { body: { ids: [id] }, headers: bearer(admin) })
      },
    ],
  ]

  it.each(revokers)('%s between the read and the write is not undone', async (_name, revoke) => {
    const login = (await T.login()).json
    const id = (await sessionsOf(T)).at(-1)!.id
    const db = T.payload.db as any
    const updateOne = db.updateOne
    let revoked: { status: number } | undefined
    let intercepted = false
    // Run the revocation to completion just before the rotation writes the row.
    db.updateOne = async function (args: any) {
      if (!intercepted && args.collection === 'mobile-sessions' && args.data?.refreshCount === 1 && !args.data?.revokedAt) {
        intercepted = true
        revoked = await revoke(login, id)
      }
      return updateOne.call(this, args)
    }
    let refreshed
    try {
      refreshed = await T.call('post', '/users/mobile/refresh', { body: { refreshToken: login.refreshToken } })
    } finally {
      db.updateOne = updateOne
    }
    expect(intercepted).toBe(true)
    expect(revoked?.status).toBe(200)
    expect((await sessionsOf(T, { id: { equals: id } }))[0].revokedAt).toBeTruthy()
    // 401, or 500 where the database aborts the rotation as a write conflict (MongoDB replica set)
    expect(refreshed.status).not.toBe(200)
    expect((await T.call('post', '/users/mobile/refresh', { body: { refreshToken: login.refreshToken } })).status).toBe(401)
  })
})

describe('the same refresh token redeemed by several server processes at once', () => {
  it('rotates once, never revokes, and never signs a caller out', async () => {
    const processes: Array<typeof import('../src/endpoints/refresh.js')> = []
    for (let i = 0; i < 3; i++) {
      vi.resetModules() // each copy gets its own in-process lock
      processes.push(await import('../src/endpoints/refresh.js'))
    }
    const opts = resolveOptions({ rateLimit: false, now: () => T.clock.t })
    for (let round = 0; round < 10; round++) {
      const login = (await T.login()).json
      const token = decryptRefreshToken(deriveKeys(SECRET).refresh, login.refreshToken)!
      const results = await Promise.allSettled(processes.map((p) => p.redeemRefresh(T.payload, opts, 'users', token)))
      const answered = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
      // A rejected promise is a 500, which clients retry (MongoDB write conflict). 'fail' would be a 401.
      expect(answered.length).toBeGreaterThan(0)
      expect(answered.map((o) => (o.kind === 'ok' ? o.count : o.kind))).toEqual(answered.map(() => 1))
      const row = (await sessionsOf(T)).at(-1)!
      expect(row.refreshCount).toBe(1)
      expect(row.revokedAt).toBeFalsy()
    }
  })
})
