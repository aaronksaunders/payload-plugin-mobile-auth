# Endpoints

Added to each configured auth collection under `basePath` (default `/mobile`). Paths below are for `users`. Every body is JSON.

| Method and path | Auth | Purpose |
| --- | --- | --- |
| `POST /api/users/mobile/login` | email and password | Start a session |
| `POST /api/users/mobile/refresh` | refresh token in body | Get new tokens |
| `POST /api/users/mobile/logout` | Bearer and/or refresh token | End a session (`?allSessions=true` ends all) |
| `GET /api/users/mobile/sessions` | Bearer | List your active sessions |
| `DELETE /api/users/mobile/sessions/:id` | Bearer | Revoke one of your sessions |

## `POST /mobile/login`

Request: `{ email, password, device? }`. `device` may contain `label`, `platform`, `deviceModel`, `osVersion` and `appVersion`.

Response `200`: `{ user, token, exp, refreshToken }`. `token` is the access token, `exp` its expiry in seconds since the epoch. `user` holds the fields the user may read under your access rules.

## `POST /mobile/refresh`

Request: `{ refreshToken }`.

Response `200`: `{ user, refreshedToken, refreshToken, exp }`. Save the new `refreshToken` before anything else; the previous one keeps working for `reuseInterval` (30 s), and an older one revokes the session with reason `reuse`.

## `POST /mobile/logout`

Request: `{ refreshToken? }` and/or `Authorization: Bearer <access token>`. The refresh token alone is enough. `?allSessions=true` needs a valid Bearer token and revokes every session of the user.

Response `200`: `{ "message": "Logged out" }`.

## `GET /mobile/sessions`

Response `200`: `{ sessions: [{ id, label, platform, deviceModel, osVersion, appVersion, createdAt, refreshedAt, expiresAt, current }] }`. `current` marks the session of the token used.

## `DELETE /mobile/sessions/:id`

Response `200`: `{ "message": "Session revoked" }` (reason `user`). An unknown id and another user's id both return `404`.

## Errors

| Status | When |
| --- | --- |
| `401` | Bad credentials or any bad, expired, revoked or replayed token. Body: `{"errors":[{"message":"Authentication failed"}]}`. A locked account also returns `401`, with Payload's lockout message |
| `403` | A mobile token sent to Payload's own `refresh-token` endpoint. On normal REST calls an expired or revoked access token is treated as signed out, so protected collections answer `403` |
| `404` | Revoking a session that is not yours or does not exist |
| `429` | Rate limited. See the `Retry-After` header |

Worked examples with `curl` and `fetch`: [Use from any mobile app](/guide/http-api).
