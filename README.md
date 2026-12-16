# @clearlyinnovative/payload-plugin-mobile-auth

**Secure mobile auth for Payload CMS. Works with any mobile app.**

A Payload 3 plugin that gives mobile apps long-lived, revocable sign-in with rotating refresh tokens. It is plain JSON over HTTP, so any app that can make a request can use it. A JavaScript client is included, with adapters to copy into your app for Capacitor and Expo (React Native).

**Documentation: https://aaronksaunders.github.io/payload-plugin-mobile-auth/**

[![Watch the walkthrough on YouTube](https://img.youtube.com/vi/oAGkUhTJlA0/hqdefault.jpg)](https://youtu.be/oAGkUhTJlA0)

## Core features

- Short-lived access tokens (15 minutes by default) and rotating refresh tokens (30 days, extended on each refresh)
- Reuse detection: replaying an old refresh token after the grace window revokes that session
- One session per device, listable and revocable by the user or by an admin
- `Authorization: Bearer <token>` works on normal Payload REST calls and in access control
- Sessions are revoked on password change and removed when the user is deleted
- No tokens or token hashes stored in the database
- Rate limiting on the auth endpoints
- JavaScript client with single-flight refresh, retry and restore on app start

![Before and after. With stock Payload, an expired token forces the user to sign in again, and the workaround of a very long-lived token means a stolen token keeps working with nothing to detect it. With this plugin, the app refreshes silently so the user stays signed in, and replaying a stolen, retired refresh token after 30 seconds revokes that session.](https://raw.githubusercontent.com/aaronksaunders/payload-plugin-mobile-auth/main/docs-assets/before-after.png)

## Installation

```sh
pnpm add @clearlyinnovative/payload-plugin-mobile-auth
```

Requires `payload` 3.94 or later. Runs on SQLite, PostgreSQL and MongoDB.

> Until 0.2.1 this package was published as `payload-plugin-mobile-auth`. To move, see [0.3.0 in the changelog](CHANGELOG.md#030).

## Basic usage

```ts
// payload.config.ts
import { buildConfig } from 'payload'
import { mobileAuth } from '@clearlyinnovative/payload-plugin-mobile-auth'

export default buildConfig({
  // ...
  admin: { user: 'admins' }, // keep admins in their own collection
  collections: [Admins, Users],
  plugins: [mobileAuth()],
})
```

Then run `npx payload generate:types` and `npx payload generate:importmap`. App users sign in with `POST /api/users/mobile/login`.

> [!IMPORTANT]
> Keep admins in a separate collection from your app users. See [Server setup](https://aaronksaunders.github.io/payload-plugin-mobile-auth/guide/server-setup).

In your app:

```ts
import { createMobileAuthClient } from '@clearlyinnovative/payload-plugin-mobile-auth/client'

export const auth = createMobileAuthClient({ baseUrl: 'https://cms.example.com', storage: mySecureStorage })

await auth.restore() // on app start
await auth.login(email, password)
const res = await auth.fetch('/api/users/me') // Bearer added, refreshed when needed
```

## Documentation

| | |
| --- | --- |
| [Guide](https://aaronksaunders.github.io/payload-plugin-mobile-auth/guide/introduction) | Install, server setup, configuration, HTTP API, JavaScript client, databases |
| [Recipes](https://aaronksaunders.github.io/payload-plugin-mobile-auth/recipes/capacitor) | Capacitor, Expo, physical devices, public sign-up, shared rate-limit store |
| [Security](https://aaronksaunders.github.io/payload-plugin-mobile-auth/security/) | Security model, controls, operational notes |
| [API reference](https://aaronksaunders.github.io/payload-plugin-mobile-auth/api/) | Plugin, endpoints, client, admin, types |
| [Payload 4 migration](https://aaronksaunders.github.io/payload-plugin-mobile-auth/migration) | Moving to Payload 4's built-in refresh tokens |

## Examples

Sample apps in this repository (not part of the npm package):

- [Capacitor example](https://github.com/aaronksaunders/payload-plugin-mobile-auth/tree/main/examples/capacitor)
- [Expo (React Native) example](https://github.com/aaronksaunders/payload-plugin-mobile-auth/tree/main/examples/expo)

## Development

```sh
pnpm install
cp dev/.env.example dev/.env   # set PAYLOAD_SECRET and the SEED_* logins
pnpm seed && pnpm dev          # http://localhost:3000/admin
pnpm test
pnpm docs:dev                  # docs site on http://localhost:5173
```

See [CONTRIBUTING.md](https://github.com/aaronksaunders/payload-plugin-mobile-auth/blob/main/CONTRIBUTING.md) and [SECURITY.md](https://github.com/aaronksaunders/payload-plugin-mobile-auth/blob/main/SECURITY.md).

## License

[MIT](https://github.com/aaronksaunders/payload-plugin-mobile-auth/blob/main/LICENSE)
