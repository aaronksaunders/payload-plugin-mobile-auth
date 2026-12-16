# Client

```ts
import { createMobileAuthClient } from '@clearlyinnovative/payload-plugin-mobile-auth/client'

createMobileAuthClient(options: MobileAuthClientOptions): MobileAuthClient
```

No framework dependency. Works in Capacitor, Expo / React Native, browsers and Node.js. Setup and examples: [Guide → JavaScript client](/guide/client).

## Options

| Option | Default | Meaning |
| --- | --- | --- |
| `baseUrl` | required | Server URL. `http://` is refused except for `localhost`, `127.0.0.1` and `10.0.2.2` |
| `storage` | required | `TokenStorage`: `{ get, set, remove }` for the refresh token |
| `device` | none | `DeviceInfo`, or a function returning one, sent on login |
| `endpoints` | `/api/users/mobile/{login,refresh,logout,sessions}` | Path overrides, for another collection, `basePath` or the [Payload 4 move](/migration) |
| `refreshLeewaySeconds` | `60` | Refresh this long before the access token expires |
| `onResume` | none | `(cb) => unsubscribe`, called when the app returns to the foreground |
| `allowInsecureHttp` | `false` | Allow any `http://` URL. Development only |
| `debug` | `false` | Enables `debugGetRefreshToken()` |
| `fetch`, `now` | globals | Overrides, for tests |

## Methods

| Method | Returns | Notes |
| --- | --- | --- |
| `login(email, password)` | `Promise<{ user, exp }>` | Stores the refresh token, emits `signedIn` |
| `fetch(path, init?)` | `Promise<Response>` | Adds the Bearer token for `baseUrl`'s origin only. A `401` or `403` triggers one shared refresh and one retry |
| `restore()` | `Promise<true \| false \| 'offline'>` | Cold start from storage. `'offline'` keeps the token and retries with backoff |
| `refresh()` | `Promise<void>` | Force a refresh, shared with automatic ones |
| `logout({ allSessions? })` | `Promise<void>` | Signs out locally whatever the server answers |
| `sessions()` | `Promise<unknown[]>` | The user's active sessions |
| `revokeSession(id)` | `Promise<void>` | Revoke one session |
| `getState()` | `MobileAuthState` | `{ signedIn, user, exp, sid, refreshing }` |
| `on(listener)` | `() => void` | Subscribe to events; returns an unsubscribe |
| `debugGetRefreshToken()` | `Promise<string \| null>` | Only with `debug: true` |
| `destroy()` | `void` | Stop timers and resume listeners |

## Events

| Event | Fields |
| --- | --- |
| `signedIn` | `user`, `exp`, `sid` |
| `refreshed` | `exp`, `sid`, `trigger` (`'proactive'`, `'resume'`, `'retry-401'`, `'cold-start'`, `'manual'`) |
| `signedOut` | `reason` (`'logout'`, `'refresh-rejected'`, `'unauthorized'`, `'no-stored-session'`) |
| `refreshError` | `message`, `retryInMs` |

Full type definitions: [Types](/api/types#client).
