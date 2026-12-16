# JavaScript client

`@clearlyinnovative/payload-plugin-mobile-auth/client` handles storage, refresh and retry for you. It has no framework dependency. You give it a storage adapter for the refresh token:

```ts
import { createMobileAuthClient, type TokenStorage } from '@clearlyinnovative/payload-plugin-mobile-auth/client'

const storage: TokenStorage = {
  get: async (key) => mySecureStore.get(key), // return null when missing
  set: async (key, value) => mySecureStore.set(key, value),
  remove: async (key) => mySecureStore.remove(key),
}

export const auth = createMobileAuthClient({ baseUrl: 'https://cms.example.com', storage })

// On app start, before showing protected screens
const restored = await auth.restore() // true | false | 'offline'

await auth.login(email, password)
const res = await auth.fetch('/api/users/me') // adds the Bearer token, refreshes when needed

const unsubscribe = auth.on((event) => {
  if (event.type === 'signedOut') showSignIn(event.reason)
})

await auth.logout() // or auth.logout({ allSessions: true })
```

### Client options

| Option | Default | Meaning |
| --- | --- | --- |
| `baseUrl` | required | Server URL. `http://` is refused except for `localhost`, `127.0.0.1` and `10.0.2.2` |
| `storage` | required | `{ get, set, remove }` for the refresh token |
| `device` | none | Device info object, or a function returning one, sent on login |
| `endpoints` | `/api/users/mobile/{login,refresh,logout,sessions}` | Path overrides, for another collection or `basePath` |
| `refreshLeewaySeconds` | `60` | Refresh this long before the access token expires |
| `onResume` | none | `(cb) => unsubscribe`, called when the app returns to the foreground |
| `allowInsecureHttp` | `false` | Allow any `http://` URL. Development only |
| `debug` | `false` | Enables `debugGetRefreshToken()` |
| `fetch`, `now` | globals | Overrides, for tests |

### Methods and events

`login(email, password)`, `fetch(path, init)`, `logout({ allSessions })`, `sessions()`, `revokeSession(id)`, `restore()`, `refresh()`, `getState()`, `on(listener)`, `debugGetRefreshToken()` and `destroy()`.

Events: `signedIn`, `refreshed`, `signedOut` (with a `reason`) and `refreshError` (with `retryInMs`).

- `refresh()`, `logout()` and `revokeSession(id)` resolve with no value. Read the result from `getState()` or the events.
- `login()` resolves with `{ user, exp }`, `sessions()` with the array of sessions.
- While signed in, the client keeps a timer running for the next refresh. A Node.js script that stays signed in does not exit until it calls `destroy()` (or `logout()`).
- Concurrent requests share one refresh.
- `restore()` returns `'offline'` when the server cannot be reached. The stored token is kept and the client retries.
- The Bearer token is only sent to `baseUrl`'s origin.

Platform adapters: [Capacitor](/recipes/capacitor), [Expo](/recipes/expo). Full type reference: [API → Client](/api/client).
