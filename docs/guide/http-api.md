# Use from any mobile app

You do not need the JavaScript client. Swift, Kotlin, Flutter, React Native or anything else can call these endpoints directly. Paths below are for the `users` collection and the default `basePath`.

| Method and path | Auth | Purpose |
| --- | --- | --- |
| `POST /api/users/mobile/login` | email and password | Start a session |
| `POST /api/users/mobile/refresh` | refresh token in body | Get new tokens |
| `POST /api/users/mobile/logout` | Bearer and/or refresh token | End a session |
| `GET /api/users/mobile/sessions` | Bearer | List your active sessions |
| `DELETE /api/users/mobile/sessions/:id` | Bearer | Revoke one of your sessions |

**What your app must do:**

1. Store the refresh token in the platform's secure storage (iOS Keychain, Android Keystore-backed storage). Keep the access token in memory.
2. Every refresh returns a **new** refresh token. Save it before doing anything else and discard the old one.
3. Run only one refresh at a time. Reusing an old refresh token after 30 seconds revokes the session.
4. When refresh returns `401`, delete the stored token and show the sign-in screen. On a network error or `5xx`, keep the token and try again later.

### Log in

```sh
curl -X POST https://cms.example.com/api/users/mobile/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"you@example.com","password":"YOUR_PASSWORD","device":{"label":"My phone","platform":"ios"}}'
```

```json
{
  "user": { "id": 1, "email": "you@example.com", "collection": "users" },
  "token": "<access token>",
  "exp": 1796868006,
  "refreshToken": "<refresh token>"
}
```

`exp` is in seconds since the epoch. `user` holds the fields that user may read under your access rules, as `GET /api/users/<id>` with their token would return them; if your rules do not let users read their own document, it holds only `id`, `email` and `collection`. `device` is optional; it may contain `label`, `platform`, `deviceModel`, `osVersion` and `appVersion`.

### Call your API

```sh
curl https://cms.example.com/api/users/me -H 'Authorization: Bearer <access token>'
```

An expired or revoked access token is treated as signed out, so protected collections answer `403` (Payload's behavior) and `/api/users/me` returns `"user": null`. Refresh to find out whether the session is still alive.

### Refresh

```sh
curl -X POST https://cms.example.com/api/users/mobile/refresh \
  -H 'Content-Type: application/json' \
  -d '{"refreshToken":"<refresh token>"}'
```

```json
{
  "user": { "id": 1, "email": "you@example.com", "collection": "users" },
  "refreshedToken": "<new access token>",
  "refreshToken": "<new refresh token>",
  "exp": 1796868906
}
```

Note that the access token is called `token` on login and `refreshedToken` on refresh.

The same with `fetch`. `secureStore` stands for your platform's secure storage:

```js
async function refresh() {
  const res = await fetch('https://cms.example.com/api/users/mobile/refresh', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: await secureStore.get('refreshToken') }),
  })
  if (res.status === 401) {
    await secureStore.remove('refreshToken')
    return null // signed out
  }
  if (!res.ok) throw new Error(`refresh failed: ${res.status}`) // keep the token, retry later
  const data = await res.json()
  await secureStore.set('refreshToken', data.refreshToken)
  return data.refreshedToken
}
```

### Log out

```sh
curl -X POST https://cms.example.com/api/users/mobile/logout \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer <access token>' \
  -d '{"refreshToken":"<refresh token>"}'
```

```json
{ "message": "Logged out" }
```

The refresh token alone is enough, so you can still sign out after the access token has expired. Add `?allSessions=true` (needs a valid Bearer token) to sign out every device.

### List and revoke sessions

```sh
curl https://cms.example.com/api/users/mobile/sessions -H 'Authorization: Bearer <access token>'
```

```json
{
  "sessions": [
    {
      "id": 1,
      "label": "My phone",
      "platform": "ios",
      "deviceModel": null,
      "osVersion": null,
      "appVersion": null,
      "createdAt": "2026-12-09T12:00:00.000Z",
      "refreshedAt": "2026-12-09T12:15:00.000Z",
      "expiresAt": "2027-01-08T12:15:00.000Z",
      "current": true
    }
  ]
}
```

```sh
curl -X DELETE https://cms.example.com/api/users/mobile/sessions/1 -H 'Authorization: Bearer <access token>'
```

```json
{ "message": "Session revoked" }
```

The type of `id` depends on your database. An unknown id and another user's id both return `404`.

### Errors

| Status | When |
| --- | --- |
| `401` | Bad credentials or any bad, expired, revoked or replayed token. The body is `{"errors":[{"message":"Authentication failed"}]}`. A locked account also returns `401`, with Payload's lockout message |
| `429` | Rate limited. See the `Retry-After` header |

Full request and response reference: [API → Endpoints](/api/endpoints).
