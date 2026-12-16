# Changelog

## 0.3.0

### BREAKING: the package is now `@clearlyinnovative/payload-plugin-mobile-auth`

The code is the same as 0.2.1; only the package name changed. `payload-plugin-mobile-auth` is deprecated and gets no further releases.

To move:

1. Swap the package:

   ```sh
   pnpm remove payload-plugin-mobile-auth
   pnpm add @clearlyinnovative/payload-plugin-mobile-auth
   ```

2. Change every import from `'payload-plugin-mobile-auth'`, `'payload-plugin-mobile-auth/client'` and `'payload-plugin-mobile-auth/admin'` to the same path under `@clearlyinnovative/`.
3. Regenerate the admin import map: `npx payload generate:importmap` (or start the dev server once). The sessions list's **Revoke selected** button is now registered as `@clearlyinnovative/payload-plugin-mobile-auth/admin#RevokeSelectedButton`; with an old import map the button is missing from the admin panel.

Stored sessions, refresh tokens and access tokens keep working: nobody is signed out and no app release is needed for the server change. Apps that use the client update the import when they next ship.

## 0.2.1

Security release. Upgrade the server; nothing changes in the client and no app update is needed.

**After upgrading, access tokens issued by 0.2.0 or earlier are refused once.** The app refreshes as it does for any expired access token (the included client does this by itself) and carries on. Refresh tokens are unchanged, so nobody is signed out.

### Security

- **Fixed: an access token could become valid again, or valid for another user, when a database id was reused.** An access token named its session only by id. SQLite hands the id of a deleted row out again, so within the access token's lifetime (15 minutes by default):
  - after an admin deleted a session row and the same user signed in again, the old access token worked again;
  - after a user was deleted, and a new user and their first session received the same ids, the deleted user's access token signed in as the new user.

  Access tokens now carry a digest of the session's random binding id and are checked against the row on every request, as refresh tokens already were. Affects 0.1.0 to 0.2.0 on SQLite. PostgreSQL and MongoDB do not reuse ids. With `checkSessionOnEachRequest: false` the session row is not read at all, so this check does not run: see the README
- **Fixed: a mobile access token could be exchanged for a Payload token.** Payload's own `POST /api/<collection>/refresh-token` accepted a mobile Bearer token. With `auth.useSessions: false` on the collection it returned a Payload JWT that was not tied to the mobile session: it kept working after the session was revoked and could renew itself. With sessions on (the default) the request failed with a `500`. Both now answer `403`
- **Fixed: login and refresh returned fields the user is not allowed to read.** The `user` in both responses was read with access control off, so a field with field-level `read` access (for example an admin-only note on the user) was sent to the app. `user` is now read with the user's own access: the same fields as `GET /api/<collection>/<id>` with their token. If your rules do not let users read their own document, `user` contains only `id`, `email` and `collection`
- **Fixed: rate-limit memory could be filled.** The login limit is keyed by the email from the request body, of any length, and the in-memory store only removed expired entries once it held 10,000 keys. Keys longer than 128 characters are now replaced by a digest (also for a custom `rateLimit.store`), expired entries are removed about once per window, and the in-memory store holds at most 100,000 keys
- Documented, not changed: without a trusted client IP (the default on Next.js) the login limit is per email, so it does not slow down an attacker who tries one password against many emails, and Payload's own `/api/<collection>/login` is not covered by this plugin's rate limit. See "Limitations" in the README

### Tests

- A regression test for each fix above (`test/security-0.2.1.test.ts`), run on SQLite, PostgreSQL and MongoDB

## 0.2.0

### BREAKING: the Capacitor adapters are no longer part of the package

`payload-plugin-mobile-auth/client/capacitor` has been removed, so the package depends on no mobile framework. The server plugin and `payload-plugin-mobile-auth/client` are unchanged.

To upgrade a Capacitor app:

1. Copy [`examples/capacitor/src/lib/capacitor.ts`](https://github.com/aaronksaunders/payload-plugin-mobile-auth/blob/main/examples/capacitor/src/lib/capacitor.ts) into your app.
2. Change the import from `'payload-plugin-mobile-auth/client/capacitor'` to your copy, for example `'./capacitor'`. The function names are the same, and stored tokens keep working.
3. Keep `@aparajita/capacitor-secure-storage`, `@capacitor/app` and `@capacitor/device` in your app's dependencies.

### Installing

- `payload` is now an optional peer dependency, so installing the package in a mobile app no longer downloads Payload. A server still needs `payload` 3.94 or later, which a Payload project already has
- The `react` peer dependency also accepts React 18, so installing in a React 18 app no longer fails with `ERESOLVE`
- The Capacitor packages are no longer listed as peer dependencies

### Security

- Fixed: a revocation that arrived while the same session was being refreshed could be silently undone. Logout, logout of all sessions or an admin revoke reported success, but the session stayed active and the new refresh token kept working. Affects 0.1.0 to 0.1.2 on SQLite (default settings) and PostgreSQL. The refresh endpoint now rotates with one atomic conditional update that writes only the rotation fields
- As a result, a refresh no longer runs collection hooks on `mobile-sessions`

### Tests and documentation

- The test suite can run on PostgreSQL and MongoDB (`TEST_DB=postgres` or `TEST_DB=mongodb`), and CI runs all three databases
- Added tests for revocation during a refresh and for concurrent refreshes from separate server processes
- README: tested databases and versions, MongoDB write conflicts, and how to run the tests per database

## 0.1.2

Documentation only; no code changes.

- README: Expo (React Native) setup section with a secure storage adapter; `expo` added to the package keywords

## 0.1.1

Documentation only; no code changes.

- README: walkthrough video, a clearer "Why" section with a before/after diagram, and links to the Capacitor and Expo examples
- README links are absolute, so they work on npm

## 0.1.0

First release.

- `mobileAuth()` plugin for Payload 3: login, refresh, logout, session list and revoke endpoints
- Rotating refresh tokens with a grace window and reuse detection
- `mobile-sessions` collection with a bulk Revoke button in the admin panel
- Session revocation on password change and removal on user delete
- Rate limiting with a pluggable store
- JavaScript client (`payload-plugin-mobile-auth/client`) and Capacitor adapters (`payload-plugin-mobile-auth/client/capacitor`)
