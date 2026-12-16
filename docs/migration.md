# Payload 4 migration

Moving to Payload 4 removes the plugin. Users sign in once more, because Payload 4 cannot read plugin tokens.

| Area | Payload 3 + plugin | Payload 4 built-in |
| --- | --- | --- |
| Enable | `plugins: [mobileAuth()]` | `auth.refreshTokens: true` |
| Login | `POST /api/users/mobile/login` | `POST /api/users/login` |
| Refresh | `POST /api/users/mobile/refresh` with `{ refreshToken }` | `POST /api/users/refresh-token` with `{ refreshToken }` |
| Responses | `{ user, token, exp, refreshToken }` / `{ user, refreshedToken, refreshToken, exp }` | same shapes |
| Header | `Authorization: Bearer` | `Authorization: Bearer` or `JWT` (both accepted) |
| Sessions list / revoke one | `GET /mobile/sessions`, `DELETE /mobile/sessions/:id`, `mobile-sessions` collection | not in core. Keep these endpoints (below) |

Steps:

1. Upgrade Payload, remove `mobileAuth()` from `plugins`, set `auth.refreshTokens: true` on the collection.
2. In the client, set the `endpoints` option to the Payload 4 paths: `{ login: '/api/users/login', refresh: '/api/users/refresh-token' }`.
3. Ship the new app build. Users with the old build get a "session ended" state and sign in again. Plan for that, and tell users.
4. Keep the sessions endpoints if your app has a "Your devices" screen. Payload 4 has no list or revoke-one endpoint. Keep `mobile-sessions` and the plugin's `GET`/`DELETE` handlers as small custom endpoints, or drop the screen. Payload 4 never reads these rows, so they cannot sign anyone out. Delete the collection once old clients are gone.
