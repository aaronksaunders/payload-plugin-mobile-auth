# Configuration

All options are optional: `mobileAuth({ ... })`.

| Option | Default | Meaning |
| --- | --- | --- |
| `collections` | `['users']` | Auth collections that get mobile auth |
| `accessTokenExpiration` | `900` | Access token lifetime in seconds |
| `refreshTokenExpiration` | `2592000` (30 days) | Session lifetime in seconds, extended on each refresh |
| `reuseInterval` | `30000` | Grace window in milliseconds in which the previous refresh token still works |
| `checkSessionOnEachRequest` | `true` | Confirm on every request that the session exists, is not revoked and is the one the token was issued for (one database read). With `false`, an access token keeps working until it expires, whatever happens to its session: see [Limitations](/security/operations) |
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

To share rate limits between server processes, see [Shared rate-limit store](/recipes/rate-limit-store).
