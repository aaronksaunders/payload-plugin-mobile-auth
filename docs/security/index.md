# Security model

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

The full list of controls is in [Controls (S1–S16)](/security/controls).
