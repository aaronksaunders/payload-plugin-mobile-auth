# Changelog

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
