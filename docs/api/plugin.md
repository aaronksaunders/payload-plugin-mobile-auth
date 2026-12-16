# Plugin

```ts
import { mobileAuth } from '@clearlyinnovative/payload-plugin-mobile-auth'

mobileAuth(options?: MobileAuthOptions): Plugin
```

Add it to `plugins` in `payload.config.ts`. All options are optional; see [Configuration](/guide/configuration) for the table and [Types](/api/types#mobileauthoptions) for the type.

## What it changes in your config

For each collection in `options.collections` that has `auth` enabled (others are skipped with a warning):

- **Auth strategy:** a `mobile-jwt` strategy is appended to `auth.strategies`, so `Authorization: Bearer <access token>` authenticates normal REST calls and access control. `req.user._strategy` is `'mobile-jwt'` for these requests.
- **Endpoints:** `login`, `refresh`, `logout`, `sessions` and `sessions/:id` under `basePath` (default `/mobile`). See [Endpoints](/api/endpoints).
- **Hooks:** an `afterOperation` hook revokes the user's mobile sessions on password change (update and reset-password) when `revokeOnPasswordChange` is on; a `beforeDelete` hook removes them when the user is deleted. Payload's own `refresh-token` endpoint answers `403` to a mobile token.

Across the config:

- **Collection:** a `mobile-sessions` collection (`sessionsSlug`), one row per signed-in device. It holds ids, counters, dates and device details, never tokens. Admins (users of `config.admin.user` not signed in with a mobile token) can read, update and revoke every row; the list view has a **Revoke** button for selected rows.
- **CORS:** `allowedOrigins` are merged into `config.cors`, with `Authorization` added to the allowed headers. A `cors: '*'` config is left alone and logs a warning on start.
- **onInit:** the incoming `onInit` is awaited first; then the plugin warns if `cors` is `'*'`.

## Other server exports

| Export | Use |
| --- | --- |
| `MemoryRateLimitStore` | The default in-memory rate-limit store: `new MemoryRateLimitStore(now?, maxEntries = 100_000)`. Reuse it for your own limits, for example on [sign-up](/recipes/sign-up) |
| `decideRefresh(session, tokenCount, now, reuseInterval)` | The pure rotation rule: returns `'rotate'`, `'grace'`, `'revoke'` or `'reject'` |
| `redeemRefresh(...)` | The refresh operation used by the endpoint, for custom endpoints (for example after a Payload 4 move) |
| `GENERIC_401_BODY` | The body every token failure returns: `{"errors":[{"message":"Authentication failed"}]}` |
