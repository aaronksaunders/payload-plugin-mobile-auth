# Changelog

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
