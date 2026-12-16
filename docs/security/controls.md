# Controls (S1–S16)

Each security requirement and how the plugin meets it.

| # | Requirement | How it is met |
| --- | --- | --- |
| S1 | Refresh token only in Keychain / Keystore | Client stores it only through the `storage` adapter, and the Capacitor and Expo adapters use secure storage |
| S2 | Access token only in memory, short life | Client keeps it in memory. Default life is 900 s |
| S3 | Header auth, no ambient credentials | `Authorization: Bearer`, `credentials: 'omit'`. No cookie, so no CSRF |
| S4 | Separate keys, never Payload's JWT key | HKDF derives the access and refresh keys separately from the mobile secret. A mobile token never passes as a Payload token or the reverse |
| S5 | AES-256-GCM for refresh tokens | Authenticated encryption, so tampered tokens fail. `payload.encrypt` is not used |
| S6 | No token or hash stored server-side | Session rows hold ids, counters and dates only, so a database leak yields no usable tokens |
| S6b | Refresh token bound to its own session | The encrypted token carries the session id, the user id, the collection and a random per-session `bindingId` (128 bits, kept server-side, never returned by the API or shown in the admin panel). Refresh and logout refuse a token whose values do not match the row, without revoking anything. So a database that reuses a deleted session's id (SQLite does) cannot hand one user's old token another user's session. Tokens are `v2.`; older `v1.` tokens are refused and those users sign in again |
| S7 | Rotation, grace, reuse detection | Each refresh bumps `refreshCount`. The previous token works for `reuseInterval` (30 s). A token older than that revokes the session with reason `reuse` |
| S8 | Password check through `payload.login` | Lockout applies |
| S9 | Rate limits on login and refresh | Default 10 per 60 s. Valid refreshes per session, login per IP or per email, `X-Forwarded-For` trusted only with `trustProxy` |
| S10 | Generic 401 | One body for every token failure |
| S11 | Constant-time comparisons | The code never compares a secret as a string. `jose` verifies access tokens with an HMAC check, and the AES-GCM tag check verifies refresh tokens. Both run in constant time. The only comparisons left are of counters and ids, which are not secret |
| S12 | CORS limited, warn on `'*'` | Plugin merges only configured origins and logs a warning if `cors` is `'*'` |
| S13 | HTTPS outside local development | Client refuses `http://` base URLs unless the host is local or `allowInsecureHttp` is set. The server cannot see TLS behind a proxy, so it does nothing here. Put TLS in front of it |
| S14 | Tokens never logged or in URLs | Tokens travel in headers and bodies only |
| S15 | Password change revokes sessions. User delete removes them | `afterOperation` hook (update and reset-password) and `beforeDelete` hook |

See also the [security model](/security/) and [operational notes](/security/operations).
