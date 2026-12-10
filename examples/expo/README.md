# Expo example

A small notes app (Expo SDK 58, React Native) that signs in to Payload with [`payload-plugin-mobile-auth`](https://www.npmjs.com/package/payload-plugin-mobile-auth), installed from npm. It runs in Expo Go, so no native build is needed.

**Watch the walkthrough:** https://youtu.be/oAGkUhTJlA0

## What it demonstrates

- Sign in once and stay signed in: the access token is refreshed silently with a rotating refresh token
- Using the framework-independent client in React Native with your own storage adapter on `expo-secure-store` (Keychain / Keystore)
- Session restore on a cold start
- Calling your own collection (`notes`) with owner-only access rules
- Listing signed-in devices and revoking one
- A replayed (stolen) refresh token revoking the session
- An optional biometric lock on launch (off by default)
- A **Debug** tab with a token countdown, **Force refresh**, **Copy refresh token**, **Fire 5 parallel requests** and a refresh log

## Prerequisites

| Tool | Version |
| --- | --- |
| Node.js | 22.13 or later (tested with 22.19). Payload 3.95, which gets installed alongside the plugin, warns unless Node is `^22.23.5`, `^24.22.3` or `>=26.13.1` |
| pnpm | 10 (tested with 10.17.1) |
| iOS | macOS with Xcode and an iOS simulator, or a phone with Expo Go |
| Android | Android Studio with an emulator, or a phone with Expo Go |
| Expo Go | A version that supports SDK 58. The Expo CLI installs it on simulators and emulators |

## 1. Start the backend

The backend is the small Payload app in [`dev/`](../../dev) at the root of this repository.

```sh
git clone https://github.com/aaronksaunders/payload-plugin-mobile-auth.git
cd payload-plugin-mobile-auth
pnpm install
cp dev/.env.example dev/.env
```

Edit `dev/.env`:

| Variable | Needed | Meaning |
| --- | --- | --- |
| `PAYLOAD_SECRET` | yes | Any long random string: `openssl rand -hex 32` |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | yes | Admin panel login, created by the seed |
| `SEED_USER_EMAIL`, `SEED_USER_PASSWORD` | yes | The app user you sign in with |
| `SEED_USER_2_EMAIL`, `SEED_USER_2_PASSWORD` | no | A second user, to see that each user only reads their own notes |
| `MOBILE_AUTH_ACCESS_TTL` | no | Access token lifetime in seconds. Set `60` to watch refreshes happen |
| `DATABASE_URI` | no | Defaults to the SQLite file `dev/dev.db` |

Then:

```sh
pnpm seed    # creates the accounts and a few notes
pnpm dev     # http://localhost:3000  (admin panel at /admin)
```

## 2. Configure the app

In a second terminal:

```sh
cd examples/expo
pnpm install
cp .env.example .env
```

This folder is a standalone project with its own lockfile. It is not part of the root pnpm install.

| Variable in `.env` | Default | Meaning |
| --- | --- | --- |
| `EXPO_PUBLIC_API_URL` | per platform, see below | Full backend URL |
| `EXPO_PUBLIC_API_PORT` | `3000` | Change only the port |
| `EXPO_PUBLIC_DEMO_MODE` | `true` in `.env.example` | Shows the Debug tab and the demo account buttons |
| `EXPO_PUBLIC_ALLOW_INSECURE_HTTP` | `true` in `.env.example` | Allow `http://` to any host. Development only |
| `EXPO_PUBLIC_REFRESH_LEEWAY` | `15` in `.env.example` | Refresh this many seconds before expiry |
| `EXPO_PUBLIC_DEMO_USER_1_EMAIL`, `..._PASSWORD`, and `_2_` | unset | Optional **Fill Alice** / **Fill Bob** buttons. Copy the `SEED_USER_*` values here |
| `EXPO_PUBLIC_FEATURE_SCENARIO_GUIDE` | on in demo mode | The "Demo script" checklist on the Debug tab |

Everything starting with `EXPO_PUBLIC_` is bundled into the app, so never put real secrets there. After changing a value, restart with `pnpm start --clear`.

## 3. Run it

### iOS simulator

```sh
pnpm ios
```

The simulator reaches your computer at `http://localhost:3000`.

### Android emulator

```sh
pnpm android
```

The emulator reaches your computer at `http://10.0.2.2:3000`, which the app uses automatically. Leave `EXPO_PUBLIC_API_URL` unset.

### Physical device

1. Put the phone and your computer on the same network.
2. Set `EXPO_PUBLIC_API_URL=http://<your computer's LAN IP>:3000` in `.env`.
3. Run `pnpm start --clear` and scan the QR code with Expo Go (Android) or the Camera app (iOS).

## How the plugin is wired in

### Server: [`dev/payload.config.ts`](../../dev/payload.config.ts)

```ts
plugins: [
  mobileAuth({
    accessTokenExpiration,
    // ...allowedOrigins for web views. React Native sends no Origin header, so CORS does not apply here.
  }),
],
```

[`dev/collections/Notes.ts`](../../dev/collections/Notes.ts) is an ordinary collection. Its access rules work with the mobile Bearer token because the plugin sets `req.user`:

```ts
const ownerOnly: Access = ({ req: { user } }) => {
  if (!user) return false
  if (isStaff(user)) return true
  return { owner: { equals: user.id } }
}
```

### Client: [`src/lib/client.ts`](./src/lib/client.ts)

```ts
import { createMobileAuthClient } from 'payload-plugin-mobile-auth/client'
import { expoSecureStorage } from './secureStorage'

export const client = createMobileAuthClient({
  baseUrl: API_URL,
  storage: expoSecureStorage(),
  device: deviceInfo,   // from expo-device and expo-constants
  onResume,             // an AppState listener
  allowInsecureHttp: ALLOW_INSECURE_HTTP,
  refreshLeewaySeconds: REFRESH_LEEWAY_SECONDS,
  debug: DEMO_MODE,
})
```

### Storage adapter: [`src/lib/secureStorage.ts`](./src/lib/secureStorage.ts)

The package is framework-neutral and ships no adapters. For Expo this is all it takes; copy it into your app:

```ts
import * as SecureStore from 'expo-secure-store'
import type { TokenStorage } from 'payload-plugin-mobile-auth/client'

export function expoSecureStorage({ prefix = 'mobileAuth_' }: { prefix?: string } = {}): TokenStorage {
  const options: SecureStore.SecureStoreOptions = {
    // iOS: readable after the first unlock, never moved to another device by a backup or iCloud.
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  }
  return {
    get: (key) => SecureStore.getItemAsync(prefix + key, options),
    set: (key, value) => SecureStore.setItemAsync(prefix + key, value, options),
    remove: (key) => SecureStore.deleteItemAsync(prefix + key, options),
  }
}
```

### Where to look

| File | What it shows |
| --- | --- |
| [`src/lib/auth.tsx`](./src/lib/auth.tsx) | `client.restore()` on launch, and reacting to `signedIn` / `refreshed` / `signedOut` |
| [`src/screens/SignIn.tsx`](./src/screens/SignIn.tsx) | `client.login(email, password)` |
| [`src/screens/Notes.tsx`](./src/screens/Notes.tsx) | `client.fetch('/api/notes')`: adds the token and refreshes when needed |
| [`src/screens/Devices.tsx`](./src/screens/Devices.tsx) | `client.sessions()` and `client.revokeSession(id)` |
| [`src/screens/Settings.tsx`](./src/screens/Settings.tsx) | `client.logout()` and `client.logout({ allSessions: true })` |
| [`src/screens/Debug.tsx`](./src/screens/Debug.tsx) | `client.refresh()`, parallel requests, `debugGetRefreshToken()` |

## Things to try

Set `MOBILE_AUTH_ACCESS_TTL=60` in `dev/.env` and restart the backend first.

1. **Sign in.** Your notes load. With a second seeded user, each sees only their own.
2. **Session restore.** Close the app (or Expo Go) completely and open it again. It goes straight to Notes.
3. **Silent refresh.** Open Debug and watch the countdown. The log shows a `proactive` refresh before it reaches zero.
4. **Force refresh.** Tap **Force refresh**. The log shows a `manual` refresh and the countdown restarts.
5. **Parallel requests.** Tap **Fire 5 parallel requests**. All five return 200, with at most one refresh between them (usually none while the token is fresh).
6. **Revoke a device.** Sign in on a second simulator or emulator. On the first, open **Devices** and tap **Revoke** on the other one. On the second, tap **Reload** on Notes: it shows **Your session ended**. You can also revoke in the admin panel under *Mobile Sessions*.
7. **Password change.** Change the user's password in the admin panel. The app is signed out the next time it talks to the server.
8. **Stolen token replay.** Below.

### Stolen token replay

This plays an attacker who copied the refresh token.

1. In the app, open Debug and tap **Copy refresh token**.
2. Tap **Force refresh**. The copied token is now old.
3. From `examples/expo`, replay it. The script waits 31 seconds, because the previous token is still accepted for 30 (to cover lost responses).

```sh
# iOS simulator (reads the simulator's clipboard)
../replay-attack.sh "$(xcrun simctl pbpaste booted)"

# Android emulator, with clipboard sharing on: reads the Mac clipboard
../replay-attack.sh

# Anywhere else: paste the token
../replay-attack.sh 'PASTE_TOKEN_HERE'
```

Prefix with `API=http://localhost:PORT` if the backend is not on port 3000. The script prints `STATUS 401`, and the app shows **Your session ended** on its next refresh: the whole session was revoked, for the attacker and for the app.

The same without the script:

```sh
sleep 31
curl -i -X POST http://localhost:3000/api/users/mobile/refresh \
  -H 'content-type: application/json' \
  -d '{"refreshToken":"PASTE_TOKEN_HERE"}'
```

## Troubleshooting

| Problem | Fix |
| --- | --- |
| "Can't reach the server" | Is `pnpm dev` running in the repository root? Check the API address shown on the sign-in screen or in Settings |
| A change in `.env` has no effect | `pnpm start --clear` |
| Phone cannot connect | Use your computer's LAN IP, not `localhost`. Check your firewall |
| Port 8081 is in use | `pnpm start --port 8082` |
| Expo Go says the project is incompatible | Update Expo Go to a version with SDK 58 |
| Sign in fails with the right password | Run `pnpm seed` in the repository root. Changing `SEED_*` later does not change existing accounts |
| Sign in fails after several wrong tries | The account locks for 10 minutes, or the rate limit applies. Wait, or unlock the user in the admin panel |
| No Debug tab or Fill buttons | Set `EXPO_PUBLIC_DEMO_MODE=true` (and the `EXPO_PUBLIC_DEMO_USER_*` values), then `pnpm start --clear` |
| Face ID lock does not work | Face ID is not available inside Expo Go. Make a development build with `npx expo run:ios` |

## What was and was not tested

Tested for this folder, with a fresh install from npm:

- Type check, `expo-doctor` (20/20 checks) and `expo export` for iOS and Android
- In Expo Go on an iOS 26.5 simulator: sign in, notes, session restore after closing the app, parallel requests, and the stolen token replay through to "Your session ended"

Not tested here:

- Running on an Android emulator (an earlier copy of this app was run on one, before it moved into this repository)
- Physical devices
- The biometric lock, and development or release builds

There is no web version: `expo-secure-store` works on iOS and Android only.

## Links

- [Plugin README](https://github.com/aaronksaunders/payload-plugin-mobile-auth#readme)
- [npm package](https://www.npmjs.com/package/payload-plugin-mobile-auth)
- [Capacitor example](../capacitor)
- [Video walkthrough](https://youtu.be/oAGkUhTJlA0)
- [Expo docs](https://docs.expo.dev/)
