import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { buildConfig, getPayload, handleEndpoints, type Payload } from 'payload'
import { mobileAuth, type MobileAuthOptions } from '../src/index.js'

// Payload skips the dev schema push when a previous instance in this process had the same schema; each test DB is fresh.
process.env.PAYLOAD_FORCE_DRIZZLE_PUSH = 'true'

export const SECRET = 'test-secret-test-secret-test-secret-1234'
export const EMAIL = 'alice@example.com'
export const PASSWORD = 'correct-horse-battery'

export type Ctx = {
  payload: Payload
  config: any
  clock: { t: number }
  call: (method: string, path: string, opts?: { body?: unknown; headers?: Record<string, string> }) => Promise<{ status: number; text: string; json: any }>
  login: (password?: string) => Promise<{ status: number; text: string; json: any }>
}

export async function boot(opts: { plugin?: MobileAuthOptions | false; key: string; transactionOptions?: any }): Promise<Ctx> {
  const dir = mkdtempSync(join(tmpdir(), 'mobile-auth-'))
  const clock = { t: Date.parse('2026-12-07T12:00:00Z') }
  const config = await buildConfig({
    secret: SECRET,
    typescript: { autoGenerate: false },
    db: sqliteAdapter({ client: { url: `file:${join(dir, 'test.db')}` }, ...(opts.transactionOptions ? { transactionOptions: opts.transactionOptions } : {}) }),
    collections: [{ slug: 'users', auth: { maxLoginAttempts: 5, lockTime: 600000 }, fields: [] }],
    plugins: opts.plugin === false ? [] : [mobileAuth({ now: () => clock.t, ...(opts.plugin ?? {}) })],
  })
  const payload = await getPayload({ config, key: opts.key })
  // schema push can lag behind getPayload() when a real SQLite transaction mode is on: retry briefly
  for (let i = 0; ; i++) {
    try {
      await payload.create({ collection: 'users', data: { email: EMAIL, password: PASSWORD } })
      break
    } catch (e: any) {
      if (i >= 20 || !String(e?.cause?.message ?? e?.message).includes('no such table')) throw e
      await new Promise((r) => setTimeout(r, 250))
    }
  }
  const call: Ctx['call'] = async (method, path, o = {}) => {
    const request = new Request(`http://localhost:3000/api${path}`, {
      method: method.toUpperCase(),
      headers: { 'content-type': 'application/json', ...(o.headers ?? {}) },
      body: o.body === undefined ? undefined : JSON.stringify(o.body),
    })
    const res = await handleEndpoints({ config, request, payloadInstanceCacheKey: opts.key } as any)
    const text = await res.text()
    let json: any
    try { json = JSON.parse(text) } catch { json = undefined }
    return { status: res.status, text, json }
  }
  const login = (password = PASSWORD) => call('post', '/users/mobile/login', { body: { email: EMAIL, password, device: { label: 'iPhone test', platform: 'ios' } } })
  return { payload, config, clock, call, login }
}

export function flipByte(token: string): string {
  const i = token.length - 5
  const c = token[i] === 'A' ? 'B' : 'A'
  return token.slice(0, i) + c + token.slice(i + 1)
}

export const bearer = (t: string) => ({ authorization: `Bearer ${t}` })
export const EMAIL_B = 'bob@example.com'

/** Creates a second user and logs in as them over the mobile endpoint. */
export async function loginAs(ctx: Ctx, email: string, password = PASSWORD, headers: Record<string, string> = {}) {
  return ctx.call('post', '/users/mobile/login', { body: { email, password, device: { label: `dev-${email}`, platform: 'android' } }, headers })
}
export async function createUser(ctx: Ctx, email: string, password = PASSWORD) {
  return ctx.payload.create({ collection: 'users', data: { email, password } })
}
export async function sessionsOf(ctx: Ctx, where: any = {}) {
  return (await ctx.payload.find({ collection: 'mobile-sessions' as never, where, sort: 'id', limit: 100, depth: 0, pagination: false, overrideAccess: true })).docs as any[]
}
