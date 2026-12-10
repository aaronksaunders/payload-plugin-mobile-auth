# Changelog

## Unreleased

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
