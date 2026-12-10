# Changelog

## 0.1.0

First release.

- `mobileAuth()` plugin for Payload 3: login, refresh, logout, session list and revoke endpoints
- Rotating refresh tokens with a grace window and reuse detection
- `mobile-sessions` collection with a bulk Revoke button in the admin panel
- Session revocation on password change and removal on user delete
- Rate limiting with a pluggable store
- JavaScript client (`payload-plugin-mobile-auth/client`) and Capacitor adapters (`payload-plugin-mobile-auth/client/capacitor`)
