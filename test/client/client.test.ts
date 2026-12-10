import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMobileAuthClient, type MobileAuthEvent, type TokenStorage } from '../../src/client/index.js'

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
const jwt = (sid: string, exp: number) => `${b64({ alg: 'HS256' })}.${b64({ sid, exp })}.sig`
const SECRET_RT = 'RT-SECRET-0'

function makeStorage(initial?: string) {
  const data = new Map<string, string>()
  const log: string[] = []
  if (initial) data.set('mobileAuth.refreshToken', initial)
  const storage: TokenStorage = {
    async get(k) {
      return data.get(k) ?? null
    },
    async set(k, v) {
      log.push('set')
      data.set(k, v)
    },
    async remove(k) {
      log.push('remove')
      data.delete(k)
    },
  }
  return { storage, data, log }
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const T0 = 1_800_000_000_000
let n = 0
beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(T0)
  n = 0
})
afterEach(() => vi.useRealTimers())

function setup(opts: { fetchImpl: (url: string, init?: RequestInit) => Promise<Response>; stored?: string; extra?: object }) {
  const s = makeStorage(opts.stored)
  const fetchMock = vi.fn(opts.fetchImpl)
  const events: MobileAuthEvent[] = []
  const client = createMobileAuthClient({
    baseUrl: 'https://api.example.com',
    storage: s.storage,
    fetch: fetchMock as unknown as typeof fetch,
    debug: true,
    ...opts.extra,
  })
  client.on((e) => events.push(e))
  return { client, fetchMock, events, ...s }
}
const nowSec = () => Math.floor(Date.now() / 1000)
const refreshBody = (expIn = 900) => {
  n++
  return { user: { id: 1 }, refreshedToken: jwt('sess1', nowSec() + expIn), refreshToken: `RT-SECRET-${n}`, exp: nowSec() + expIn }
}
const loginBody = (expIn = 900) => ({ user: { id: 1 }, token: jwt('sess1', nowSec() + expIn), exp: nowSec() + expIn, refreshToken: SECRET_RT })

describe('mobile auth client', () => {
  it('login stores refresh token, keeps access token in memory, decodes sid, sends device', async () => {
    const { client, fetchMock, data, events } = setup({
      fetchImpl: async () => json(loginBody()),
      extra: { device: { label: 'Pixel' } },
    })
    const r = await client.login('a@b.c', 'pw')
    expect(r.exp).toBe(nowSec() + 900)
    expect(data.get('mobileAuth.refreshToken')).toBe(SECRET_RT)
    expect(client.getState()).toMatchObject({ signedIn: true, sid: 'sess1' })
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('https://api.example.com/api/users/mobile/login')
    expect(init!.credentials).toBe('omit')
    expect(JSON.parse(init!.body as string).device).toEqual({ label: 'Pixel' })
    expect(events[0]).toMatchObject({ type: 'signedIn', sid: 'sess1' })
    client.destroy()
  })

  it('concurrent 401s trigger exactly one refresh', async () => {
    let refreshCalls = 0
    const { client } = setup({
      fetchImpl: async (url, init) => {
        if (url.endsWith('/login')) return json(loginBody())
        if (url.endsWith('/refresh')) {
          refreshCalls++
          await new Promise((r) => setTimeout(r, 50))
          return json(refreshBody())
        }
        const auth = new Headers(init!.headers).get('Authorization')!
        return auth.includes(jwt('sess1', nowSec() + 900)) && refreshCalls > 0 ? json({ ok: 1 }) : new Response('no', { status: 401 })
      },
    })
    await client.login('a', 'b')
    // Make the original token distinguishable from the refreshed one.
    vi.setSystemTime(T0 + 1000)
    const ps = [client.fetch('/api/notes'), client.fetch('/api/notes'), client.fetch('/api/notes')]
    await vi.advanceTimersByTimeAsync(100)
    const res = await Promise.all(ps)
    expect(res.map((r) => r.status)).toEqual([200, 200, 200])
    expect(refreshCalls).toBe(1)
    client.destroy()
  })

  it('refresh writes the new refresh token to storage before swapping the access token', async () => {
    const order: string[] = []
    const s = makeStorage(SECRET_RT)
    const origSet = s.storage.set
    s.storage.set = async (k, v) => {
      order.push(`storage.set;token=${client.getState().exp}`)
      await origSet(k, v)
    }
    const body = refreshBody()
    const client = createMobileAuthClient({
      baseUrl: 'https://api.example.com',
      storage: s.storage,
      fetch: (async () => json(body)) as unknown as typeof fetch,
    })
    client.on((e) => e.type === 'refreshed' && order.push('refreshed'))
    expect(client.getState().exp).toBeNull()
    await client.restore()
    // at storage.set time the state still had no access token; swap/emit came after
    expect(order).toEqual(['storage.set;token=null', 'refreshed'])
    expect(s.data.get('mobileAuth.refreshToken')).toBe('RT-SECRET-1')
    client.destroy()
  })

  it('refresh 401 clears storage and emits signedOut(refresh-rejected)', async () => {
    const { client, events, data } = setup({ stored: SECRET_RT, fetchImpl: async () => new Response('x', { status: 401 }) })
    expect(await client.restore()).toBe(false)
    expect(data.has('mobileAuth.refreshToken')).toBe(false)
    expect(events).toContainEqual({ type: 'signedOut', reason: 'refresh-rejected' })
  })

  it('network error keeps stored token, emits refreshError and retries with backoff', async () => {
    let calls = 0
    const { client, events, data } = setup({
      stored: SECRET_RT,
      fetchImpl: async () => {
        calls++
        if (calls < 3) throw new TypeError('offline')
        return json(refreshBody())
      },
    })
    expect(await client.restore()).toBe('offline')
    expect(data.get('mobileAuth.refreshToken')).toBe(SECRET_RT)
    expect(events).toContainEqual({ type: 'refreshError', message: 'network error', retryInMs: 1000 })
    await vi.advanceTimersByTimeAsync(1000)
    expect(calls).toBe(2)
    expect(events).toContainEqual({ type: 'refreshError', message: 'network error', retryInMs: 2000 })
    await vi.advanceTimersByTimeAsync(2000)
    expect(calls).toBe(3)
    expect(client.getState().signedIn).toBe(true)
    client.destroy()
  })

  it('proactive refresh fires at exp-60', async () => {
    let refreshCalls = 0
    const { client, events } = setup({
      fetchImpl: async (url) => {
        if (url.endsWith('/login')) return json(loginBody(900))
        refreshCalls++
        return json(refreshBody(900))
      },
    })
    await client.login('a', 'b')
    await vi.advanceTimersByTimeAsync(838_000)
    expect(refreshCalls).toBe(0)
    await vi.advanceTimersByTimeAsync(3_000)
    expect(refreshCalls).toBe(1)
    expect(events.some((e) => e.type === 'refreshed' && e.trigger === 'proactive' && e.grace === false)).toBe(true)
    client.destroy()
  })

  it('restore() with empty storage returns false and emits signedOut(no-stored-session)', async () => {
    const { client, events, fetchMock } = setup({ fetchImpl: async () => json({}) })
    expect(await client.restore()).toBe(false)
    expect(events).toEqual([{ type: 'signedOut', reason: 'no-stored-session' }])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('endpoints override switches to Payload 4 paths', async () => {
    const { client, fetchMock } = setup({
      fetchImpl: async (url) => (url.endsWith('/login') ? json(loginBody()) : json([])),
      extra: { endpoints: { login: '/api/users/login', refresh: '/api/users/refresh-token', sessions: '/api/custom/sessions' } },
    })
    await client.login('a', 'b')
    await client.sessions()
    await client.revokeSession('abc')
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
      'https://api.example.com/api/users/login',
      'https://api.example.com/api/custom/sessions',
      'https://api.example.com/api/custom/sessions/abc',
    ])
    expect(fetchMock.mock.calls[2]![1]!.method).toBe('DELETE')
    client.destroy()
  })

  it('refuses http:// baseUrl except localhost/10.0.2.2 or allowInsecureHttp', () => {
    const mk = (baseUrl: string, allowInsecureHttp?: boolean) =>
      createMobileAuthClient({ baseUrl, storage: makeStorage().storage, allowInsecureHttp })
    expect(() => mk('http://api.example.com')).toThrow(/http/)
    expect(() => mk('http://localhost:3000').destroy()).not.toThrow()
    expect(() => mk('http://10.0.2.2:3000').destroy()).not.toThrow()
    expect(() => mk('http://192.168.1.5', true).destroy()).not.toThrow()
  })

  it('401 after refresh+retry emits signedOut(unauthorized); logout clears even if server fails', async () => {
    const { client, events, data } = setup({
      fetchImpl: async (url) => {
        if (url.endsWith('/login')) return json(loginBody())
        if (url.endsWith('/refresh')) return json(refreshBody())
        if (url.endsWith('/logout')) throw new TypeError('offline')
        return new Response('no', { status: 401 })
      },
    })
    await client.login('a', 'b')
    const r = await client.fetch('/api/notes')
    expect(r.status).toBe(401)
    expect(events).toContainEqual({ type: 'signedOut', reason: 'unauthorized' })
    await client.login('a', 'b')
    await client.logout({ allSessions: true })
    expect(events.at(-1)).toEqual({ type: 'signedOut', reason: 'logout' })
    expect(data.size).toBe(0)
    expect(client.getState().signedIn).toBe(false)
  })

  it('debugGetRefreshToken only works with debug:true', async () => {
    const c = createMobileAuthClient({ baseUrl: 'https://x.io', storage: makeStorage(SECRET_RT).storage })
    await expect(c.debugGetRefreshToken()).rejects.toThrow()
  })

  it('never passes a token value to any console method across a full flow', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug', 'trace'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}))
    const accessTokens: string[] = []
    const { client } = setup({
      fetchImpl: async (url) => {
        if (url.endsWith('/login')) {
          const b = loginBody()
          accessTokens.push(b.token)
          return json(b)
        }
        if (url.endsWith('/refresh')) {
          if (n >= 1) throw new TypeError('offline')
          const b = refreshBody()
          accessTokens.push(b.refreshedToken)
          return json(b)
        }
        return new Response('no', { status: 401 })
      },
    })
    await client.login('a', 'b')
    await client.fetch('/x').catch(() => {})
    await client.refresh().catch(() => {})
    await vi.advanceTimersByTimeAsync(5000)
    await client.logout()
    const dump = JSON.stringify(spies.flatMap((s) => s.mock.calls))
    for (const t of [...accessTokens, SECRET_RT, 'RT-SECRET']) expect(dump).not.toContain(t)
    spies.forEach((s) => s.mockRestore())
    client.destroy()
  })

  it('403 on a revoked session (probe 401) -> refresh -> retry succeeds', async () => {
    let refreshCalls = 0
    const { client } = setup({
      fetchImpl: async (url) => {
        if (url.endsWith('/login')) return json(loginBody())
        if (url.endsWith('/refresh')) {
          refreshCalls++
          return json(refreshBody())
        }
        if (refreshCalls === 0) return new Response('no', { status: url.endsWith('/sessions') ? 401 : 403 })
        return json({ ok: 1 })
      },
    })
    await client.login('a', 'b')
    const res = await client.fetch('/api/notes')
    expect(res.status).toBe(200)
    expect(refreshCalls).toBe(1)
    client.destroy()
  })

  it('revoked (probe 401) and refresh 401 emits signedOut and returns the original 403', async () => {
    const { client, events } = setup({
      fetchImpl: async (url) => {
        if (url.endsWith('/login')) return json(loginBody())
        if (url.endsWith('/refresh')) return new Response('no', { status: 401 })
        if (url.endsWith('/sessions')) return new Response('no', { status: 401 })
        return new Response('forbidden', { status: 403 })
      },
    })
    await client.login('a', 'b')
    const res = await client.fetch('/api/notes')
    expect(res.status).toBe(403)
    expect(events).toContainEqual({ type: 'signedOut', reason: 'refresh-rejected' })
    expect(client.getState().signedIn).toBe(false)
    client.destroy()
  })

  it('genuine 403: one probe, no refresh, original 403 returned, still signed in', async () => {
    let refreshCalls = 0
    let probes = 0
    const { client, events } = setup({
      fetchImpl: async (url) => {
        if (url.endsWith('/login')) return json(loginBody())
        if (url.endsWith('/refresh')) {
          refreshCalls++
          return json(refreshBody())
        }
        if (url.endsWith('/sessions')) {
          probes++
          return json({ sessions: [] })
        }
        return new Response('forbidden', { status: 403 })
      },
    })
    await client.login('a', 'b')
    const res = await client.fetch('/api/admin-only')
    expect(res.status).toBe(403)
    expect(probes).toBe(1)
    expect(refreshCalls).toBe(0)
    expect(events.some((e) => e.type === 'signedOut')).toBe(false)
    expect(client.getState().signedIn).toBe(true)
    client.destroy()
  })

  it('403 with a probe network error returns the original 403 without refresh', async () => {
    let refreshCalls = 0
    const { client } = setup({
      fetchImpl: async (url) => {
        if (url.endsWith('/login')) return json(loginBody())
        if (url.endsWith('/refresh')) {
          refreshCalls++
          return json(refreshBody())
        }
        if (url.endsWith('/sessions')) throw new TypeError('network')
        return new Response('forbidden', { status: 403 })
      },
    })
    await client.login('a', 'b')
    const res = await client.fetch('/api/admin-only')
    expect(res.status).toBe(403)
    expect(refreshCalls).toBe(0)
    client.destroy()
  })

  it('5 parallel genuine 403s cause one probe and no refresh', async () => {
    let refreshCalls = 0
    let probes = 0
    const { client } = setup({
      fetchImpl: async (url) => {
        if (url.endsWith('/login')) return json(loginBody())
        if (url.endsWith('/refresh')) {
          refreshCalls++
          return json(refreshBody())
        }
        if (url.endsWith('/sessions')) {
          probes++
          await Promise.resolve()
          return json({ sessions: [] })
        }
        return new Response('forbidden', { status: 403 })
      },
    })
    await client.login('a', 'b')
    const rs = await Promise.all([1, 2, 3, 4, 5].map((i) => client.fetch(`/api/x${i}`)))
    expect(rs.map((r) => r.status)).toEqual([403, 403, 403, 403, 403])
    expect(probes).toBe(1)
    expect(refreshCalls).toBe(0)
    client.destroy()
  })

  it('restore() offline keeps the stored token, returns "offline", and a later refresh emits refreshed', async () => {
    let online = false
    const { client, events, data } = setup({
      stored: 'RT-SECRET-stored',
      fetchImpl: async () => {
        if (!online) throw new TypeError('offline')
        return json(refreshBody())
      },
    })
    expect(await client.restore()).toBe('offline')
    expect(data.get('mobileAuth.refreshToken')).toBe('RT-SECRET-stored')
    expect(events.some((e) => e.type === 'signedOut')).toBe(false)
    expect(events[0]).toMatchObject({ type: 'refreshError' })
    online = true
    await vi.advanceTimersByTimeAsync(1500)
    expect(events.at(-1)).toMatchObject({ type: 'refreshed' })
    expect(client.getState().signedIn).toBe(true)
    client.destroy()
  })

  it('restore() with a 401 clears storage and returns false', async () => {
    const { client, data, events } = setup({
      stored: 'RT-SECRET-stored',
      fetchImpl: async () => new Response('no', { status: 401 }),
    })
    expect(await client.restore()).toBe(false)
    expect(data.size).toBe(0)
    expect(events).toContainEqual({ type: 'signedOut', reason: 'refresh-rejected' })
    client.destroy()
  })

  it('app resume refreshes when the access token is near expiry, not otherwise', async () => {
    let resume: () => void = () => {}
    const { client, events } = setup({
      fetchImpl: async (url) => (url.endsWith('/login') ? json(loginBody(900)) : json(refreshBody())),
      extra: { onResume: (cb: () => void) => ((resume = cb), () => {}) },
    })
    await client.login('a', 'b')
    resume()
    await vi.advanceTimersByTimeAsync(0)
    expect(events.some((e) => e.type === 'refreshed')).toBe(false)
    vi.setSystemTime(T0 + 850_000) // 50s left, inside the 60s leeway
    resume()
    await vi.advanceTimersByTimeAsync(0)
    expect(events.at(-1)).toMatchObject({ type: 'refreshed', trigger: 'resume' })
    client.destroy()
  })

  it('logout sends the stored refresh token in the body and the Bearer header', async () => {
    const { client, fetchMock } = setup({
      fetchImpl: async (url) => (url.endsWith('/login') ? json(loginBody()) : new Response(null, { status: 200 })),
    })
    await client.login('a', 'b')
    await client.logout({ allSessions: true })
    const [url, init] = fetchMock.mock.calls.find(([u]) => String(u).includes('/logout'))!
    expect(String(url)).toContain('allSessions=true')
    expect(JSON.parse(init!.body as string)).toEqual({ refreshToken: SECRET_RT })
    expect(new Headers(init!.headers).get('Authorization')).toMatch(/^Bearer /)
    client.destroy()
  })

  it('fetch to another origin carries no Authorization header and never refreshes', async () => {
    const { client, fetchMock } = setup({
      fetchImpl: async (url) => (url.endsWith('/login') ? json(loginBody()) : new Response('no', { status: 401 })),
    })
    await client.login('a', 'b')
    const res = await client.fetch('https://evil.example.org/steal')
    expect(res.status).toBe(401)
    const [url, init] = fetchMock.mock.calls.at(-1)!
    expect(url).toBe('https://evil.example.org/steal')
    expect(new Headers(init!.headers).get('Authorization')).toBeNull()
    expect(init!.credentials).toBe('omit')
    expect(fetchMock.mock.calls.filter(([u]) => String(u).endsWith('/refresh'))).toHaveLength(0)
    client.destroy()
  })
})
