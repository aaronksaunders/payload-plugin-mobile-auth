# Public sign-up

The plugin signs people in; it does not create accounts. Sign-up is plain Payload: the app sends `POST /api/users` with no token, then signs in through the mobile endpoint with the same email and password. The new user gets a normal mobile session (secure storage, rotating refresh token, listed under their devices).

```
POST /api/users               { "email": "carol@example.com", "password": "..." }                  -> 201
POST /api/users/mobile/login  { "email": "carol@example.com", "password": "...", "device": {...} } -> 200 { token, refreshToken, exp, user }
```

Payload denies anonymous creates unless you allow them, so sign-up means changing the collection's `access.create`. Opening it alone is not enough: add the guards below.

| Guard | Why |
| --- | --- |
| `access.create`: anonymous callers and admins only | A signed-in mobile user cannot mint more accounts with their token |
| Allow-list of fields (`email`, `password`) for anonymous creates | Payload does not protect all of its own auth fields on create. Without the list, an anonymous create can write the `sessions` array. Add your own profile fields to the list |
| `access.create` on any role field: admins only | A body with `role: "admin"` gets the default role. Do this on every field that grants rights |
| Minimum password length | Payload has no password rule of its own |
| Per-IP rate limit | Payload's REST create has no rate limit. Reuse the plugin's `MemoryRateLimitStore`, or a [shared store](/recipes/rate-limit-store) with several instances |

## Server

```ts
// collections/signup.ts
import { APIError, ValidationError } from 'payload'
import type { Access, CollectionBeforeOperationHook, PayloadRequest } from 'payload'
import { MemoryRateLimitStore } from '@clearlyinnovative/payload-plugin-mobile-auth'

const SIGNUP_ENABLED = process.env.PUBLIC_SIGNUP === 'true'
const MIN_PASSWORD = 10
const MAX_PER_WINDOW = 20
const WINDOW_MS = 60 * 60 * 1000
const TRUST_PROXY = false // true only behind a proxy that overwrites X-Forwarded-For
const ALLOWED_FIELDS = ['email', 'password']
const store = new MemoryRateLimitStore()

const isAdmin = (req: PayloadRequest) => req.user?.collection === 'admins'

/** access.create for users: admins always, anonymous callers only when sign-up is on. */
export const signupCreateAccess: Access = ({ req }) => isAdmin(req) || (SIGNUP_ENABLED && !req.user)

function ipOf(req: PayloadRequest): string {
  if (TRUST_PROXY) {
    const first = req.headers?.get('x-forwarded-for')?.split(',')[0]?.trim()
    if (first) return first
  }
  const r = req as any
  const addr = r.ip ?? r.socket?.remoteAddress ?? r.req?.socket?.remoteAddress
  return typeof addr === 'string' && addr ? addr : 'shared'
}

/** Rate limit, password rule and field allow-list for anonymous creates. Admin creates are untouched. */
export const signupGuard: CollectionBeforeOperationHook = async ({ args, operation, req }) => {
  if (operation !== 'create' || req.user) return args

  const { count, resetAt } = await store.hit(`signup:${ipOf(req)}`, WINDOW_MS)
  if (count > MAX_PER_WINDOW) {
    const retryAfter = Math.max(1, Math.ceil((resetAt - Date.now()) / 1000))
    throw new APIError(`Too many sign-ups. Try again in ${retryAfter} s.`, 429, { retryAfter }, true)
  }

  const data = (args.data ?? {}) as Record<string, unknown>
  if (typeof data.password !== 'string' || data.password.length < MIN_PASSWORD) {
    throw new ValidationError(
      { collection: 'users', errors: [{ path: 'password', message: `Use at least ${MIN_PASSWORD} characters.` }] },
      req.t,
    )
  }
  args.data = Object.fromEntries(ALLOWED_FIELDS.filter((k) => k in data).map((k) => [k, data[k]]))
  return args
}
```

```ts
// collections/Users.ts
import type { CollectionConfig } from 'payload'
import { signupCreateAccess, signupGuard } from './signup'

export const Users: CollectionConfig = {
  slug: 'users',
  auth: true,
  access: {
    admin: () => false,
    create: signupCreateAccess,
    read: ({ req }) => (req.user?.collection === 'admins' ? true : req.user ? { id: { equals: req.user.id } } : false),
    update: ({ req }) => req.user?.collection === 'admins',
    delete: ({ req }) => req.user?.collection === 'admins',
  },
  hooks: { beforeOperation: [signupGuard] },
  fields: [
    {
      name: 'role',
      type: 'select',
      options: ['user', 'editor'],
      defaultValue: 'user',
      access: { create: ({ req }) => req.user?.collection === 'admins' },
    },
  ],
}
```

With `PUBLIC_SIGNUP` unset, only admins create users.

## App

Create the account without credentials, then run the normal mobile login:

```ts
// signUp.ts
import { auth } from './auth' // your createMobileAuthClient instance

export async function signUp(baseUrl: string, email: string, password: string) {
  const res = await fetch(`${baseUrl}/api/users`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'omit', // a stray Payload cookie must not turn this into an authenticated create
    body: JSON.stringify({ email, password }),
  })
  if (res.status === 403) throw new Error('Sign-up is turned off on this server.')
  if (res.status === 429) throw new Error('Too many sign-ups. Try again later.')
  if (!res.ok) {
    const body = await res.json().catch(() => undefined)
    const fields = (body?.errors ?? []).flatMap((e: any) => e?.data?.errors ?? [])
    throw new Error(fields.map((f: any) => f.message).join(' ') || body?.errors?.[0]?.message || `Sign-up failed (${res.status}).`)
  }
  await auth.login(email, password)
}
```

Payload answers `400` with field messages for a short password or a taken email.

## Decisions for your app

- **Email enumeration.** Payload answers `400` when the email is already registered, so sign-up tells anyone whether an account exists. Login does not (generic `401`). If that matters, verify emails or use a custom endpoint that always answers the same way.
- **Email verification.** With an email adapter, set `auth: { verify: true }` on the collection; Payload then refuses login until the link is clicked. The mobile login returns `401` for an unverified account, so tell the user to check their mail after sign-up instead of calling `login` straight away.
- **Behind a proxy.** Next.js route handlers expose no socket address, so without a trusted proxy every anonymous caller shares one rate-limit bucket. Set `TRUST_PROXY` only behind a proxy that overwrites `X-Forwarded-For`.
- **Bots.** A rate limit slows bulk sign-ups but does not stop them. Add a CAPTCHA or device attestation (App Attest, Play Integrity) if you need to.
