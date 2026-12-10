# payload-plugin-mobile-auth

**Secure mobile auth for Payload CMS. Works with any mobile app.**

A Payload 3 plugin that gives mobile apps long-lived, revocable sign-in with rotating refresh tokens. It is plain JSON over HTTP, so any app that can make a request can use it. A JavaScript client is included, with adapters to copy into your app for [Capacitor](#capacitor) and [Expo (React Native)](#expo-react-native).

[![Watch the walkthrough on YouTube](https://img.youtube.com/vi/oAGkUhTJlA0/hqdefault.jpg)](https://youtu.be/oAGkUhTJlA0)

**[Watch the walkthrough](https://youtu.be/oAGkUhTJlA0)**

## Features

- Short-lived access tokens (15 minutes by default) and rotating refresh tokens (30 days, extended on each refresh)
- Reuse detection: replaying an old refresh token after the grace window revokes that session
- One session per device, listable and revocable by the user or by an admin
- `Authorization: Bearer <token>` works on normal Payload REST calls and in access control
- Sessions are revoked on password change and removed when the user is deleted
- No tokens or token hashes stored in the database
- Rate limiting on the auth endpoints
- Optional JavaScript client with single-flight refresh, retry and restore on app start, for Capacitor, Expo (React Native) and other JavaScript apps

## Why

**Mobile users keep getting signed out.** A stock Payload token expires after `tokenExpiration` (2 hours by default). `POST /api/<collection>/refresh-token` can extend it, but only while it is still valid, and Payload 3 has no separate refresh token to fall back on. If the app stays closed past the expiry, the user has to sign in again.

**The usual workaround makes theft worse.** You can set `tokenExpiration` to weeks or months, but then a stolen token works for that long too. Whoever has it can keep renewing it, and Payload cannot tell the thief from the user.

**With this plugin,** the access token is short-lived (15 minutes by default) and the app silently gets a new one with a refresh token, so the user stays signed in. Each refresh returns a new refresh token (they rotate). If a stolen, already-used refresh token is replayed after a 30-second grace window, that session is revoked.

![Before and after. With stock Payload, an expired token forces the user to sign in again, and the workaround of a very long-lived token means a stolen token keeps working with nothing to detect it. With this plugin, the app refreshes silently so the user stays signed in, and replaying a stolen, retired refresh token after 30 seconds revokes that session.](https://raw.githubusercontent.com/aaronksaunders/payload-plugin-mobile-auth/main/docs-assets/before-after.png)

## Compatibility

| | |
| --- | --- |
| Payload | `^3.94.0` (tested with 3.94.2) |
| Node.js | 20.9 or later (tested with 22) for the server and the client. The Capacitor 9 CLI in your app project needs Node.js 24 or later |
| Database | SQLite, PostgreSQL and MongoDB ([details](#databases)) |
| Mobile app | Any app that can send HTTP requests. Adapters to copy for [Capacitor](#capacitor) (tried with Capacitor 9) and [Expo](#expo-react-native) (tried with Expo SDK 58) |

### Databases

The test suite passes on each of these, with the official Payload adapters at 3.94.2:

| Database | Adapter | Tested with | Database transactions |
| --- | --- | --- | --- |
| SQLite | `@payloadcms/db-sqlite` | Local file | None by default |
| PostgreSQL | `@payloadcms/db-postgres` | PostgreSQL 14 and 17 | Yes |
| MongoDB, replica set | `@payloadcms/db-mongodb` | MongoDB 8.0 | Yes |
| MongoDB, standalone | `@payloadcms/db-mongodb` | MongoDB 8.0 | None |

The plugin needs no database-specific setup, and does not require transactions: refresh tokens are rotated with a single conditional update.

**MongoDB:** Payload uses transactions only when the connection string contains `replicaSet=`. With them, two requests that write the same session at the same moment can collide, and MongoDB aborts one with a write conflict, which returns `500`:

- A refresh that loses can simply be retried (the included client does).
- A logout, session revoke or password change that loses changes nothing and has to be repeated. The included client's `logout()` signs out locally whatever the server answers, so in that case the session stays valid on the server until it expires or is revoked.

## Installation

```sh
pnpm add payload-plugin-mobile-auth
```

`npm install` and `yarn add` work too.

Install it on your server and, if you use the [JavaScript client](#javascript-client), in your mobile app. The server needs `payload` 3.94 or later, which a Payload project already has. It is an optional peer dependency, so a mobile app does not download Payload: it gets only this package and `jose`.

## Payload server setup

> [!IMPORTANT]
> **Keep admins in a separate collection from your app users.**
> The plugin treats every user of `config.admin.user` who did not sign in with a mobile token as an admin, and an admin can read and revoke **every** row in `mobile-sessions`. If `admin.user` is the same collection your app users sign in to, any app user with a normal Payload cookie login counts as an admin.

```ts
// payload.config.ts
import { buildConfig } from 'payload'
import { mobileAuth } from 'payload-plugin-mobile-auth'

export default buildConfig({
  // ...your db, secret, etc.
  admin: { user: 'admins' },
  collections: [
    {
      slug: 'admins', // staff who use the admin panel
      auth: true,
      access: {
        admin: ({ req }) => req.user?.collection === 'admins',
        create: ({ req }) => req.user?.collection === 'admins',
        read: ({ req }) => req.user?.collection === 'admins',
        update: ({ req }) => req.user?.collection === 'admins',
        delete: ({ req }) => req.user?.collection === 'admins',
      },
      fields: [],
    },
    {
      slug: 'users', // people who sign in from the mobile app
      auth: true,
      access: {
        admin: () => false,
        create: ({ req }) => req.user?.collection === 'admins',
        read: ({ req }) => {
          if (req.user?.collection === 'admins') return true
          return req.user ? { id: { equals: req.user.id } } : false
        },
        update: ({ req }) => req.user?.collection === 'admins',
        delete: ({ req }) => req.user?.collection === 'admins',
      },
      fields: [],
    },
  ],
  plugins: [mobileAuth()],
})
```

A project made with `create-payload-app` already has a `users` collection (`src/collections/Users.ts` in the blank template) that is also its `admin.user`. Replace it with the two collections above, or keep it and split it: rename it to `admins` and add a new `users` collection for the app.

Then regenerate the types and the import map:

```sh
npx payload generate:types
npx payload generate:importmap
```

- `generate:types` updates `payload-types.ts`. Until you run it, TypeScript rejects the config above with `This comparison appears to be unintentional because the types '"users" | undefined' and '"admins"' have no overlap`, because the generated types do not know the `admins` collection yet.
- `generate:importmap` lets the admin panel find the plugin's **Revoke** button.

### Create your first users

1. Start the server and open `/admin`. With an empty database it sends you to `/admin/create-first-user`: create the first admin there.
2. Signed in as that admin, create your app users in the **Users** collection. The config above lets only admins create users, so there is no public sign-up.

Those app users can now sign in with `POST /api/users/mobile/login`.

The plugin adds:

- a `mobile-sessions` collection, one row per signed-in device
- the mobile endpoints on each configured auth collection (`users` by default)
- a `mobile-jwt` auth strategy
- hooks that revoke sessions on password change and remove them on user delete
- your `allowedOrigins` merged into `config.cors`

In the admin panel, select rows in `mobile-sessions` and press **Revoke** to sign those devices out.

## Configuration options

All options are optional: `mobileAuth({ ... })`.

| Option | Default | Meaning |
| --- | --- | --- |
| `collections` | `['users']` | Auth collections that get mobile auth |
| `accessTokenExpiration` | `900` | Access token lifetime in seconds |
| `refreshTokenExpiration` | `2592000` (30 days) | Session lifetime in seconds, extended on each refresh |
| `reuseInterval` | `30000` | Grace window in milliseconds in which the previous refresh token still works |
| `checkSessionOnEachRequest` | `true` | Confirm on every request that the session exists, is not revoked and is the one the token was issued for (one database read). With `false`, an access token keeps working until it expires, whatever happens to its session: see [Limitations](#limitations) |
| `allowedOrigins` | `capacitor://localhost`, `ionic://localhost`, `http://localhost`, `https://localhost` | Merged into `config.cors`, with `Authorization` as an allowed header. Setting it replaces this default list |
| `secret` | `MOBILE_AUTH_SECRET`, else `PAYLOAD_SECRET` | Secret the token keys are derived from |
| `basePath` | `'/mobile'` | Endpoint prefix under each auth collection |
| `rateLimit` | `{ windowMs: 60000, max: 10, trustProxy: false }` | `false` disables rate limiting |
| `rateLimit.store` | in-memory | A `RateLimitStore`, to share limits between server processes. Keys are at most 128 characters |
| `rateLimit.trustProxy` | `false` | Take the client IP from `X-Forwarded-For` / `X-Real-IP`. Enable only behind a proxy that overwrites those headers |
| `sessionsSlug` | `'mobile-sessions'` | Slug of the added collection |
| `revokeOnPasswordChange` | `true` | Revoke mobile sessions when the password changes |
| `issuer` | `'payload-mobile-auth'` | `iss` claim of access tokens |
| `now` | `Date.now` | Clock override, for tests |

A rate limit store has one method:

```ts
import type { RateLimitStore } from 'payload-plugin-mobile-auth'

const store: RateLimitStore = {
  // Record one hit; return the count in the current window and when it ends (ms since epoch).
  async hit(key, windowMs) {
    // e.g. Redis INCR + PEXPIRE
    return { count: 1, resetAt: Date.now() + windowMs }
  },
}
```

## Use from any mobile app

You do not need the JavaScript client. Swift, Kotlin, Flutter, React Native or anything else can call these endpoints directly. Paths below are for the `users` collection and the default `basePath`.

| Method and path | Auth | Purpose |
| --- | --- | --- |
| `POST /api/users/mobile/login` | email and password | Start a session |
| `POST /api/users/mobile/refresh` | refresh token in body | Get new tokens |
| `POST /api/users/mobile/logout` | Bearer and/or refresh token | End a session |
| `GET /api/users/mobile/sessions` | Bearer | List your active sessions |
| `DELETE /api/users/mobile/sessions/:id` | Bearer | Revoke one of your sessions |

**What your app must do:**

1. Store the refresh token in the platform's secure storage (iOS Keychain, Android Keystore-backed storage). Keep the access token in memory.
2. Every refresh returns a **new** refresh token. Save it before doing anything else and discard the old one.
3. Run only one refresh at a time. Reusing an old refresh token after 30 seconds revokes the session.
4. When refresh returns `401`, delete the stored token and show the sign-in screen. On a network error or `5xx`, keep the token and try again later.

### Log in

```sh
curl -X POST https://cms.example.com/api/users/mobile/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"you@example.com","password":"YOUR_PASSWORD","device":{"label":"My phone","platform":"ios"}}'
```

```json
{
  "user": { "id": 1, "email": "you@example.com", "collection": "users" },
  "token": "<access token>",
  "exp": 1796868006,
  "refreshToken": "<refresh token>"
}
```

`exp` is in seconds since the epoch. `user` holds the fields that user may read under your access rules, as `GET /api/users/<id>` with their token would return them; if your rules do not let users read their own document, it holds only `id`, `email` and `collection`. `device` is optional; it may contain `label`, `platform`, `deviceModel`, `osVersion` and `appVersion`.

### Call your API

```sh
curl https://cms.example.com/api/users/me -H 'Authorization: Bearer <access token>'
```

An expired or revoked access token is treated as signed out, so protected collections answer `403` (Payload's behavior) and `/api/users/me` returns `"user": null`. Refresh to find out whether the session is still alive.

### Refresh

```sh
curl -X POST https://cms.example.com/api/users/mobile/refresh \
  -H 'Content-Type: application/json' \
  -d '{"refreshToken":"<refresh token>"}'
```

```json
{
  "user": { "id": 1, "email": "you@example.com", "collection": "users" },
  "refreshedToken": "<new access token>",
  "refreshToken": "<new refresh token>",
  "exp": 1796868906
}
```

Note that the access token is called `token` on login and `refreshedToken` on refresh.

The same with `fetch`. `secureStore` stands for your platform's secure storage:

```js
async function refresh() {
  const res = await fetch('https://cms.example.com/api/users/mobile/refresh', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: await secureStore.get('refreshToken') }),
  })
  if (res.status === 401) {
    await secureStore.remove('refreshToken')
    return null // signed out
  }
  if (!res.ok) throw new Error(`refresh failed: ${res.status}`) // keep the token, retry later
  const data = await res.json()
  await secureStore.set('refreshToken', data.refreshToken)
  return data.refreshedToken
}
```

### Log out

```sh
curl -X POST https://cms.example.com/api/users/mobile/logout \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer <access token>' \
  -d '{"refreshToken":"<refresh token>"}'
```

```json
{ "message": "Logged out" }
```

The refresh token alone is enough, so you can still sign out after the access token has expired. Add `?allSessions=true` (needs a valid Bearer token) to sign out every device.

### List and revoke sessions

```sh
curl https://cms.example.com/api/users/mobile/sessions -H 'Authorization: Bearer <access token>'
```

```json
{
  "sessions": [
    {
      "id": 1,
      "label": "My phone",
      "platform": "ios",
      "deviceModel": null,
      "osVersion": null,
      "appVersion": null,
      "createdAt": "2026-12-09T12:00:00.000Z",
      "refreshedAt": "2026-12-09T12:15:00.000Z",
      "expiresAt": "2027-01-08T12:15:00.000Z",
      "current": true
    }
  ]
}
```

```sh
curl -X DELETE https://cms.example.com/api/users/mobile/sessions/1 -H 'Authorization: Bearer <access token>'
```

```json
{ "message": "Session revoked" }
```

The type of `id` depends on your database. An unknown id and another user's id both return `404`.

### Errors

| Status | When |
| --- | --- |
| `401` | Bad credentials or any bad, expired, revoked or replayed token. The body is `{"errors":[{"message":"Authentication failed"}]}`. A locked account also returns `401`, with Payload's lockout message |
| `429` | Rate limited. See the `Retry-After` header |

## JavaScript client

`payload-plugin-mobile-auth/client` handles storage, refresh and retry for you. It has no framework dependency. You give it a storage adapter for the refresh token:

```ts
import { createMobileAuthClient, type TokenStorage } from 'payload-plugin-mobile-auth/client'

const storage: TokenStorage = {
  get: async (key) => mySecureStore.get(key), // return null when missing
  set: async (key, value) => mySecureStore.set(key, value),
  remove: async (key) => mySecureStore.remove(key),
}

export const auth = createMobileAuthClient({ baseUrl: 'https://cms.example.com', storage })

// On app start, before showing protected screens
const restored = await auth.restore() // true | false | 'offline'

await auth.login(email, password)
const res = await auth.fetch('/api/users/me') // adds the Bearer token, refreshes when needed

const unsubscribe = auth.on((event) => {
  if (event.type === 'signedOut') showSignIn(event.reason)
})

await auth.logout() // or auth.logout({ allSessions: true })
```

### Client options

| Option | Default | Meaning |
| --- | --- | --- |
| `baseUrl` | required | Server URL. `http://` is refused except for `localhost`, `127.0.0.1` and `10.0.2.2` |
| `storage` | required | `{ get, set, remove }` for the refresh token |
| `device` | none | Device info object, or a function returning one, sent on login |
| `endpoints` | `/api/users/mobile/{login,refresh,logout,sessions}` | Path overrides, for another collection or `basePath` |
| `refreshLeewaySeconds` | `60` | Refresh this long before the access token expires |
| `onResume` | none | `(cb) => unsubscribe`, called when the app returns to the foreground |
| `allowInsecureHttp` | `false` | Allow any `http://` URL. Development only |
| `debug` | `false` | Enables `debugGetRefreshToken()` |
| `fetch`, `now` | globals | Overrides, for tests |

### Methods and events

`login(email, password)`, `fetch(path, init)`, `logout({ allSessions })`, `sessions()`, `revokeSession(id)`, `restore()`, `refresh()`, `getState()`, `on(listener)`, `debugGetRefreshToken()` and `destroy()`.

Events: `signedIn`, `refreshed`, `signedOut` (with a `reason`) and `refreshError` (with `retryInMs`).

- `refresh()`, `logout()` and `revokeSession(id)` resolve with no value. Read the result from `getState()` or the events.
- `login()` resolves with `{ user, exp }`, `sessions()` with the array of sessions.
- While signed in, the client keeps a timer running for the next refresh. A Node.js script that stays signed in does not exit until it calls `destroy()` (or `logout()`).
- Concurrent requests share one refresh.
- `restore()` returns `'offline'` when the server cannot be reached. The stored token is kept and the client retries.
- The Bearer token is only sent to `baseUrl`'s origin.

## Capacitor

The Capacitor 9 CLI (`npx cap ...`) needs Node.js 24 or later.

The package has no built-in Capacitor adapter, but the example app has one in a single file. Install the package, a third-party secure storage plugin and the two Capacitor plugins the adapter uses:

```sh
npm install payload-plugin-mobile-auth @aparajita/capacitor-secure-storage @capacitor/app @capacitor/device
npx cap sync
```

Copy [`capacitor.ts`](https://github.com/aaronksaunders/payload-plugin-mobile-auth/blob/main/examples/capacitor/src/lib/capacitor.ts) from the example into your app, then create the client:

```ts
// auth.ts
import { createMobileAuthClient } from 'payload-plugin-mobile-auth/client'
import { capacitorDeviceInfo, capacitorOnResume, capacitorSecureStorage } from './capacitor'

export const auth = createMobileAuthClient({
  baseUrl: 'https://cms.example.com',
  storage: capacitorSecureStorage({ prefix: 'myApp_' }),
  device: capacitorDeviceInfo(),
  onResume: capacitorOnResume,
})
```

- `capacitorSecureStorage` stores the token in the iOS Keychain or with the Android Keystore, with iCloud sync off and the item kept on this device.
- `capacitorDeviceInfo({ appVersion })` fills in the device details shown in the session list.
- `capacitorOnResume` refreshes when the app returns to the foreground.

In a browser build there is no secure storage: the token ends up in `localStorage`, readable by any script on the page.

### Local development

In development, the Android emulator reaches your computer at `10.0.2.2`; the iOS simulator uses `localhost`. The client accepts plain `http://` for both:

```ts
import { Capacitor } from '@capacitor/core'

const devUrl = Capacitor.getPlatform() === 'android' ? 'http://10.0.2.2:3000' : 'http://localhost:3000'

// in createMobileAuthClient({ ... })
baseUrl: import.meta.env.DEV ? devUrl : 'https://cms.example.com', // import.meta.env.DEV is Vite's; use your bundler's equivalent
```

On Android that is not enough. The WebView serves your app from `https://localhost`, so it blocks requests to an `http://` server as mixed content, and Android blocks cleartext traffic. For development, serve the app from `http://localhost` and allow cleartext, in `capacitor.config.ts`:

```ts
// capacitor.config.ts
import type { CapacitorConfig } from '@capacitor/cli'

// DEVELOPMENT ONLY: set CAP_DEV_HTTP=true only on your own machine.
const devHttp = process.env.CAP_DEV_HTTP === 'true'

const config: CapacitorConfig = {
  appId: 'com.example.app',
  appName: 'My App',
  webDir: 'dist',
  ...(devHttp ? { server: { androidScheme: 'http', cleartext: true } } : {}),
}

export default config
```

```sh
CAP_DEV_HTTP=true npx cap sync android
```

> [!WARNING]
> **Do not ship a build made with `androidScheme: 'http'` and `cleartext: true`.** They let the app send unencrypted traffic to any host, and changing the scheme changes the WebView's origin, so data the WebView stored (such as `localStorage`) does not carry over. `cap sync` writes them into the Android project (it edits `AndroidManifest.xml`). Before a release build, run `npx cap sync android` again without `CAP_DEV_HTTP`, which takes them back out, and use an `https://` `baseUrl`.

The plugin's default `allowedOrigins` include both `http://localhost` and `https://localhost`, so the server needs no change. iOS needs none of this.

On a physical device, `localhost` is the device itself, so use your server's HTTPS URL. To reach a development server by its LAN address over plain `http://`, also set `allowInsecureHttp: true` in development builds.

See the complete [Capacitor example app](https://github.com/aaronksaunders/payload-plugin-mobile-auth/tree/main/examples/capacitor).

## Expo (React Native)

The package has no built-in Expo adapter, but one is only a few lines on top of `expo-secure-store`. Install the package, the storage module and the two Expo modules used for device details:

```sh
npm install payload-plugin-mobile-auth
npx expo install expo-secure-store expo-device expo-constants
```

Add the storage adapter to your app:

```ts
// secureStorage.ts
import * as SecureStore from 'expo-secure-store'
import type { TokenStorage } from 'payload-plugin-mobile-auth/client'

// SecureStore keys may only contain letters, digits, ".", "-" and "_".
export function expoSecureStorage({ prefix = 'mobileAuth_' }: { prefix?: string } = {}): TokenStorage {
  const options: SecureStore.SecureStoreOptions = {
    // iOS: readable after the first unlock, never moved to another device by a backup or iCloud.
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  }
  return {
    get: (key) => SecureStore.getItemAsync(prefix + key, options),
    set: (key, value) => SecureStore.setItemAsync(prefix + key, value, options),
    remove: (key) => SecureStore.deleteItemAsync(prefix + key, options),
  }
}
```

Then create the client:

```ts
// auth.ts
import Constants from 'expo-constants'
import * as Device from 'expo-device'
import { AppState, Platform } from 'react-native'
import { createMobileAuthClient, type DeviceInfo } from 'payload-plugin-mobile-auth/client'
import { expoSecureStorage } from './secureStorage'

// In development, the Android emulator reaches your computer at 10.0.2.2; the iOS simulator uses localhost.
const devUrl = Platform.OS === 'android' ? 'http://10.0.2.2:3000' : 'http://localhost:3000'

/** Sent on login, so the session is recognisable in the session list. */
function deviceInfo(): DeviceInfo {
  const model = Device.modelName ?? undefined
  return {
    label: Device.deviceName || model || 'Expo app',
    platform: Platform.OS,
    deviceModel: model,
    osVersion: Device.osVersion ?? undefined,
    appVersion: Constants.expoConfig?.version,
  }
}

/** Calls back when the app returns to the foreground, so an expired token is refreshed at once. */
function onResume(callback: () => void): () => void {
  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') callback()
  })
  return () => subscription.remove()
}

export const auth = createMobileAuthClient({
  baseUrl: __DEV__ ? devUrl : 'https://cms.example.com',
  storage: expoSecureStorage({ prefix: 'myApp_' }),
  device: deviceInfo,
  onResume,
})
```

- `expoSecureStorage` stores the token in the iOS Keychain or encrypted with the Android Keystore.
- `deviceInfo` fills in the device details shown in the session list.
- `onResume` refreshes when the app returns to the foreground.

On a physical device, `localhost` is the device itself, so use your server's HTTPS URL. To reach a development server by its LAN address over plain `http://`, also set `allowInsecureHttp: __DEV__`.

`expo-secure-store` does not work in a web build, so this adapter is for iOS and Android only.

See the complete [Expo example app](https://github.com/aaronksaunders/payload-plugin-mobile-auth/tree/main/examples/expo).

## Examples

Sample apps in the GitHub repository (they are not part of the npm package):

- [Capacitor example](https://github.com/aaronksaunders/payload-plugin-mobile-auth/tree/main/examples/capacitor)
- [Expo (React Native) example](https://github.com/aaronksaunders/payload-plugin-mobile-auth/tree/main/examples/expo)

## Security model

- **Access tokens** are HS256 JWTs with a short life. **Refresh tokens** are encrypted with AES-256-GCM. Their keys are derived separately with HKDF, so a mobile token is never accepted as a Payload token or the reverse.
- **Nothing usable is stored server-side.** Session rows hold ids, counters, dates and device details.
- **Rotation and reuse detection.** The previous refresh token works for 30 seconds, to cover lost responses and races. An older one revokes the session.
- **Tokens are bound to their session row** by a random per-session id, so a reused database id cannot hand a session to an old token. This holds for refresh tokens and, since 0.2.1, for access tokens (checked on every request unless `checkSessionOnEachRequest` is `false`).
- **A mobile token cannot be turned into a Payload token.** Payload's own `refresh-token` endpoint answers `403` to a mobile token.
- **Login and refresh return only what the user may read.** Field-level `read` access on the user collection applies to the `user` in both responses.
- **Passwords are checked by `payload.login`,** so Payload's account lockout applies.
- **A mobile token is never an admin** for the plugin's collection.
- **Generic errors.** Token failures all look the same.
- **Bearer header only.** No cookies, so no CSRF exposure from these tokens.

Your part:

- Serve the API over HTTPS. The server does not enforce it.
- Write access rules for your own collections. Payload's default lets any signed-in user, including mobile users, do everything.
- If users can update their own account, consider refusing password and email changes from mobile tokens (`req.user._strategy === 'mobile-jwt'`), so a stolen access token cannot take over the account. [`dev/collections/Users.ts`](https://github.com/aaronksaunders/payload-plugin-mobile-auth/blob/main/dev/collections/Users.ts) shows how.

To report a vulnerability, see [SECURITY.md](https://github.com/aaronksaunders/payload-plugin-mobile-auth/blob/main/SECURITY.md).

## Limitations

- **Only Capacitor and Expo (React Native) have been run,** on simulators and emulators. No physical devices or release builds have been tried. The Expo example, with an `expo-secure-store` adapter, was run in Expo Go on an iOS 26.5 simulator and an Android 13 emulator: sign-in, notes, session restore, refresh and sign-out on both; token replay and remote revoke on iOS only. Other frameworks need their own storage adapter and are untested, as are native apps calling the HTTP endpoints directly.
- **The default rate limiter is per process.** With several instances or serverless, provide `rateLimit.store`. It holds at most 100,000 keys and drops the oldest first, so a flood of requests with different keys can push a counter out before its window ends.
- **Several server processes** share no lock: concurrent refreshes are only serialized within one process. Between processes, the conditional update stops a double rotation and stops a refresh from undoing a revocation. This is tested by simulating separate processes inside one test run, not with several servers.
- **Leave SQLite `transactionOptions` unset** (the default). With it set, a logout that arrives while a refresh is in progress fails with `SQLITE_BUSY`, and later refreshes in the same process can answer `401`.
- **MongoDB with a replica set** can answer `500` when requests for the same session collide ([details](#databases)).
- **Login rate limiting is per email** when no client IP is available (the default on Next.js). That slows down guessing one account's password, but not trying one password against many emails. Set `rateLimit.trustProxy` behind a trusted proxy to limit per IP.
- **Payload's own login is not covered.** `POST /api/users/login` still exists on the collection and this plugin does not rate limit it; only Payload's account lockout (`maxLoginAttempts`) applies there. Limit it at your proxy or firewall.
- **With `checkSessionOnEachRequest: false`** the session row is not read on normal requests. A logout, revoke or password change then only takes effect when the access token expires, and so does deleting the user: on a database that hands out the id of a deleted row again (SQLite does), a deleted user's access token could act as a new user who received the same id, until it expires. Keep the default unless you accept this.
- A client that loses a refresh response and retries after the grace window has to sign in again.

## Development

The `dev/` folder is a minimal Payload app that uses the plugin from `src/`.

```sh
pnpm install
cp dev/.env.example dev/.env   # set PAYLOAD_SECRET and the SEED_* logins
pnpm seed                      # creates one admin and one app user
pnpm dev                       # http://localhost:3000/admin

pnpm typecheck
pnpm build
pnpm test                      # plugin and client tests on SQLite; no services needed
```

To run the same tests on PostgreSQL or MongoDB, point them at a throwaway server. Each test creates its own `mobile_auth_test_*` database and drops it afterwards.

```sh
# PostgreSQL
docker run -d --rm --name mobile-auth-pg -e POSTGRES_PASSWORD=postgres -p 127.0.0.1:54329:5432 postgres:17
TEST_DB=postgres TEST_POSTGRES_URL=postgres://postgres:postgres@127.0.0.1:54329/postgres pnpm test

# MongoDB, as a one-node replica set
docker run -d --rm --name mobile-auth-mongo -p 127.0.0.1:27019:27017 mongo:8.0 --replSet rs0
docker exec mobile-auth-mongo mongosh --quiet --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"localhost:27017"}]})'
TEST_DB=mongodb TEST_MONGODB_URL='mongodb://127.0.0.1:27019/?replicaSet=rs0&directConnection=true' pnpm test

docker stop mobile-auth-pg mobile-auth-mongo
```

Leave `replicaSet=rs0` out of the URL to test MongoDB without transactions.

See [CONTRIBUTING.md](https://github.com/aaronksaunders/payload-plugin-mobile-auth/blob/main/CONTRIBUTING.md).

## License

[MIT](https://github.com/aaronksaunders/payload-plugin-mobile-auth/blob/main/LICENSE)
