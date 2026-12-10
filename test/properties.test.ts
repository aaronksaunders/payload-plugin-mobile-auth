/**
 * Property checks for the "must not break" area: refresh rotation and revocation.
 *
 * Part 1 explores the pure decision function exhaustively over a bounded state space.
 * Part 2 drives real Payload with seeded random sequences and compares against an independent model
 * written from the spec (not from decideRefresh).
 *
 * FAIL-PROOF (done by hand, each mutation applied to src, test run red, then reverted):
 *  P1 only k==n rotates ........ src/refreshDecision.ts `tokenCount === session.refreshCount` -> `>=`
 *  P2 grace boundary ........... `now - refreshedAt < reuseInterval` -> `<=`
 *  P3 revoked stays dead ....... drop `session.revokedAt ||` from the reject guard
 *  P4 refreshCount monotonic ... src/endpoints/refresh.ts rotate writes `refreshCount - 1`
 *  P5 other => revoke/reject ... final `return 'revoke'` -> `return 'grace'`
 *  P6 no token material ........ login endpoint also stores refreshToken in the `label` field
 *  All six turned the suite red (P3 and P5 also in the exhaustive part), then were reverted.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { decideRefresh, type RefreshDecision, type SessionState } from '../src/refreshDecision.js'
import { deriveKeys } from '../src/crypto/keys.js'
import { decryptRefreshToken, encryptRefreshToken } from '../src/crypto/refreshToken.js'
import { bearer, boot, SECRET, sessionsOf, type Ctx } from './helpers.js'

const REUSE = 30_000
const NOW = 1_000_000_000

// ---------- Part 1: pure, exhaustive ----------
describe('decideRefresh: exhaustive over a bounded state space', () => {
  const counts = [0, 1, 2, 3, 4]
  const tokenCounts = [0, 1, 2, 3, 4, 5]
  const deltas = [0, 1, REUSE - 1, REUSE, REUSE + 1, 10 * REUSE]
  type Row = { n: number; k: number; revoked: boolean; expired: boolean; delta: number; d: RefreshDecision }
  const rows: Row[] = []
  for (const n of counts) for (const k of tokenCounts) for (const revoked of [false, true]) for (const expired of [false, true]) for (const delta of deltas) {
    const s: SessionState = { refreshCount: n, refreshedAt: NOW - delta, expiresAt: expired ? NOW : NOW + 1000, revokedAt: revoked ? NOW - 1 : null }
    rows.push({ n, k, revoked, expired, delta, d: decideRefresh(s, k, NOW, REUSE) })
  }

  it('covers the whole space', () => expect(rows.length).toBe(5 * 6 * 2 * 2 * 6))

  it('revoked or expired or missing sessions are always rejected (a revoked session never becomes active)', () => {
    for (const r of rows.filter((r) => r.revoked || r.expired)) expect(r.d, JSON.stringify(r)).toBe('reject')
    expect(decideRefresh(null, 0, NOW, REUSE)).toBe('reject')
    expect(decideRefresh(undefined, 0, NOW, REUSE)).toBe('reject')
  })

  it('only k == n rotates', () => {
    for (const r of rows) expect(r.d === 'rotate', JSON.stringify(r)).toBe(!r.revoked && !r.expired && r.k === r.n)
  })

  it('k == n-1 inside the grace window returns current without incrementing; at/after the boundary it revokes', () => {
    for (const r of rows.filter((r) => !r.revoked && !r.expired && r.k === r.n - 1)) {
      expect(r.d, JSON.stringify(r)).toBe(r.delta < REUSE ? 'grace' : 'revoke')
    }
  })

  it('everything else on an active session revokes', () => {
    for (const r of rows.filter((r) => !r.revoked && !r.expired && r.k !== r.n && !(r.k === r.n - 1 && r.delta < REUSE))) {
      expect(r.d, JSON.stringify(r)).toBe('revoke')
    }
  })

  it('model sequences (all op strings up to length 4): refreshCount never decreases, revoked never reactivates', () => {
    type M = { n: number; refreshedAt: number; revoked: boolean }
    const dts = [0, REUSE - 1, REUSE]
    const ops: Array<{ kind: 'refresh'; back: number; dt: number } | { kind: 'revoke' }> = [{ kind: 'revoke' }]
    for (const back of [0, 1, 2, -1]) for (const dt of dts) ops.push({ kind: 'refresh', back, dt })
    const step = (m: M, now: number, op: (typeof ops)[number]): M => {
      if (op.kind === 'revoke') return { ...m, revoked: true }
      const s: SessionState = { refreshCount: m.n, refreshedAt: m.refreshedAt, expiresAt: Number.MAX_SAFE_INTEGER, revokedAt: m.revoked ? 1 : null }
      const d = decideRefresh(s, m.n - op.back, now, REUSE)
      if (d === 'rotate') return { n: m.n + 1, refreshedAt: now, revoked: false }
      if (d === 'revoke') return { ...m, revoked: true }
      return m
    }
    let seqs = 0
    const walk = (m: M, now: number, depth: number) => {
      if (depth === 4) return
      for (const op of ops) {
        const t = op.kind === 'refresh' ? now + op.dt : now
        const next = step(m, t, op)
        expect(next.n).toBeGreaterThanOrEqual(m.n)
        if (m.revoked) expect(next.revoked).toBe(true)
        if (m.revoked) expect(next.n).toBe(m.n)
        seqs++
        walk(next, t, depth + 1)
      }
    }
    walk({ n: 0, refreshedAt: 0, revoked: false }, 0, 0)
    expect(seqs).toBeGreaterThan(28000)
  })
})

// ---------- Part 2: stateful, real Payload ----------
function rng(seed: number) {
  let s = seed >>> 0
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
}

describe('stateful random sequences against real Payload', () => {
  let C: Ctx
  const keys = deriveKeys(SECRET)
  const seen = new Set<string>() // every token string ever handed out
  beforeAll(async () => {
    C = await boot({ key: 'props', plugin: { rateLimit: false, accessTokenExpiration: 900, refreshTokenExpiration: 600, reuseInterval: REUSE } })
  })
  afterAll(async () => {
    await C?.payload.destroy()
  })

  let binding = { b: '', u: '', c: 'users' }
  const tokenFor = (sid: string, k: number) => encryptRefreshToken(keys.refresh, { sid, refreshCount: k, ...binding })

  for (const seed of [1, 2, 3, 4, 5, 6]) {
    it(`seed ${seed}: 60 random steps match the spec model and keep every invariant`, async () => {
      const rand = rng(seed)
      const pick = <T>(a: T[]) => a[Math.floor(rand() * a.length)]!
      const login = (await C.login()).json
      const row = (await sessionsOf(C)).at(-1)!
      const sid = String(row.id)
      binding = { b: row.bindingId, u: String((row.user as any).value ?? row.user), c: 'users' }
      seen.add(login.token).add(login.refreshToken)
      const model = { n: 0, refreshedAt: C.clock.t, expiresAt: C.clock.t + 600_000, revoked: false }
      let accessTokens = [login.token as string]
      let lastN = 0
      let everRevoked = false

      for (let i = 0; i < 60; i++) {
        const roll = rand()
        if (roll < 0.08) {
          // admin revoke
          await C.payload.update({ collection: 'mobile-sessions' as never, id: sid, data: { revokedAt: new Date(C.clock.t).toISOString(), revokedReason: 'admin' } as never })
          model.revoked = true
        } else {
          const dt = pick([0, 0, 1000, REUSE - 1, REUSE, REUSE + 1000, 400_000, 700_000])
          C.clock.t += dt
          const back = pick([0, 0, 0, 1, 1, 2, 3, -1])
          const k = model.n - back
          const r = await C.call('post', '/users/mobile/refresh', { body: { refreshToken: k >= 0 ? tokenFor(sid, k) : 'v2.garbage' } })
          const now = C.clock.t
          let expectStatus: number
          if (k < 0) {
            expectStatus = 401 // unparsable token never touches state
          } else if (model.revoked || model.expiresAt <= now) {
            expectStatus = 401
          } else if (k === model.n) {
            expectStatus = 200
            model.n += 1
            model.refreshedAt = now
            model.expiresAt = now + 600_000
          } else if (k === model.n - 1 && now - model.refreshedAt < REUSE) {
            expectStatus = 200
          } else {
            expectStatus = 401
            model.revoked = true
          }
          expect(r.status, `step ${i} k=${k} n=${model.n} back=${back} dt=${dt}`).toBe(expectStatus)
          if (expectStatus === 200) {
            seen.add(r.json.refreshToken).add(r.json.refreshedToken)
            accessTokens.push(r.json.refreshedToken)
            // after a rotate or a grace answer, the token returned is always the one for the CURRENT count
            expect(decryptRefreshToken(keys.refresh, r.json.refreshToken)).toEqual({ sid, refreshCount: model.n, ...binding })
          } else {
            expect(r.text).toBe(JSON.stringify({ errors: [{ message: 'Authentication failed' }] }))
          }
        }

        // ---- invariants against the stored session ----
        const doc = (await sessionsOf(C, { id: { equals: sid } }))[0]
        expect(doc.refreshCount).toBe(model.n)
        expect(doc.refreshCount).toBeGreaterThanOrEqual(lastN) // never decreases
        lastN = doc.refreshCount
        expect(Boolean(doc.revokedAt)).toBe(model.revoked)
        if (everRevoked) expect(doc.revokedAt).toBeTruthy() // revoked never becomes active
        everRevoked ||= Boolean(doc.revokedAt)
        if (model.revoked) {
          for (const t of accessTokens.slice(-3)) {
            expect((await C.call('get', '/users/me', { headers: bearer(t) })).json.user, 'revoked session access token').toBeNull()
          }
        }
        // no token material in ANY mobile-sessions doc
        const dump = JSON.stringify(await sessionsOf(C))
        for (const t of seen) expect(dump.includes(t), 'token string found at rest').toBe(false)
        expect(dump).not.toMatch(/v1\.[A-Za-z0-9_-]{20,}/)
        expect(dump).not.toMatch(/eyJ[A-Za-z0-9_-]{10,}\./)
        expect(Object.keys(doc).filter((k) => /token|hash|secret|jwt|cipher/i.test(k))).toEqual([])
      }
    })
  }
})
