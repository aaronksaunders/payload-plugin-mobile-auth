# Capacitor example

A small notes app (Capacitor 9, React, Vite) that signs in to Payload with [`@clearlyinnovative/payload-plugin-mobile-auth`](https://www.npmjs.com/package/@clearlyinnovative/payload-plugin-mobile-auth), installed from npm.

**Watch the walkthrough:** https://youtu.be/oAGkUhTJlA0

## What it demonstrates

- Sign in once and stay signed in: the access token is refreshed silently with a rotating refresh token
- The refresh token kept in the iOS Keychain / Android Keystore, the access token only in memory
- Session restore on a cold start
- Calling your own collection (`notes`) with owner-only access rules
- Listing signed-in devices and revoking one
- A replayed (stolen) refresh token revoking the session
- An optional biometric lock on launch (off by default)
- A **Debug** tab with a token countdown, **Force refresh**, **Copy token**, **Fire 5 parallel requests** and a refresh log

## Prerequisites

| Tool | Version |
| --- | --- |
| Node.js | **24 or later** for this app (the Capacitor 9 CLI refuses older versions) |
| pnpm | 10 (tested with 10.17.1) |
| iOS | macOS with Xcode (tested with Xcode 27.2). The app targets iOS 16 or later. Swift Package Manager is used, so no CocoaPods |
| Android | Android Studio with SDK 37 and JDK 21. The app needs Android 8.0 (API 26) or later |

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
cd examples/capacitor
pnpm install
cp .env.example .env.local
```

This folder is a standalone project with its own lockfile. It is not part of the root pnpm install.

| Variable in `.env.local` | Default | Meaning |
| --- | --- | --- |
| `VITE_API_URL` | per platform, see below | Full backend URL |
| `VITE_API_PORT` | `3000` | Change only the port |
| `VITE_DEMO_MODE` | `true` in `.env.example` | Shows the Debug tab and the demo account buttons |
| `VITE_ALLOW_INSECURE_HTTP` | `true` in `.env.example` | Allow `http://` to any host, and serve the Android WebView over `http://` (see [Android emulator](#android-emulator)). Development only: never ship a build with it set |
| `VITE_REFRESH_LEEWAY` | `15` in `.env.example` | Refresh this many seconds before expiry |
| `VITE_DEMO_USER_1_EMAIL`, `..._PASSWORD`, and `_2_` | unset | Optional **Fill Alice** / **Fill Bob** buttons. Copy the `SEED_USER_*` values here |
| `VITE_FEATURE_SCENARIO_GUIDE` | on in demo mode | The "Demo script" checklist on the Debug tab |

Everything starting with `VITE_` is built into the app, so never put real passwords there. Run `pnpm sync` again after changing any of these.

## 3. Run it

### iOS simulator

```sh
pnpm ios          # builds the web app, runs cap sync, asks which simulator
```

Or `pnpm sync && npx cap open ios` and press Run in Xcode. The simulator reaches your computer at `http://localhost:3000`.

### Android emulator

```sh
pnpm android      # or: pnpm sync && npx cap open android
```

The emulator reaches your computer at `http://10.0.2.2:3000`, which the app uses automatically. Leave `VITE_API_URL` unset.

The Android WebView normally serves the app from `https://localhost`, and from there a request to the plain `http://` backend is blocked as mixed content. So while `VITE_ALLOW_INSECURE_HTTP=true` is in `.env.local`, [`capacitor.config.ts`](./capacitor.config.ts) adds:

```ts
server: { androidScheme: 'http', cleartext: true }
```

> [!WARNING]
> **Development only. Do not ship a build made this way.** `cap sync` writes these settings into the Android project (it edits `android/app/src/main/AndroidManifest.xml` and adds a `network_security_config.xml` that permits unencrypted traffic). Before a release build, remove `VITE_ALLOW_INSECURE_HTTP` and run `pnpm sync` again, which takes them back out, and point `VITE_API_URL` at an `https://` server. Do not commit the edited manifest.

### Physical device

**iPhone.** Set `VITE_API_URL=http://<your computer's LAN IP>:3000` in `.env.local`, run `pnpm sync && npx cap open ios`, choose your team under *Signing & Capabilities*, and run. The phone and computer must be on the same network. No signing team is stored in this repository; you may also need to change the bundle id `dev.payloadmobileauth.demo`.

**Android phone.** The debug build only allows plain HTTP to `localhost` and `10.0.2.2`, so forward the port over USB:

```sh
adb reverse tcp:3000 tcp:3000
echo 'VITE_API_URL=http://localhost:3000' >> .env.local
pnpm android
```

To use a LAN address instead, add it to `android/app/src/debug/res/xml/network_security_config.xml`.

### Browser

`pnpm dev` serves the app at http://localhost:5173, which the backend's CORS list allows. A browser has no secure storage, so the refresh token ends up in `localStorage`. Use this for UI work only.

## How the plugin is wired in

### Server: [`dev/payload.config.ts`](../../dev/payload.config.ts)

```ts
plugins: [
  mobileAuth({
    accessTokenExpiration,
    // The origins of the Capacitor WebView, plus the Vite dev server of examples/capacitor.
    allowedOrigins: ['capacitor://localhost', 'ionic://localhost', 'http://localhost', 'https://localhost', 'http://localhost:5173'],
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
import { createMobileAuthClient } from '@clearlyinnovative/payload-plugin-mobile-auth/client'
import { capacitorDeviceInfo, capacitorOnResume, capacitorSecureStorage } from './capacitor'

export const client = createMobileAuthClient({
  baseUrl: API_URL,
  storage: capacitorSecureStorage(),
  device,                     // capacitorDeviceInfo(), plus a browser name on the web
  onResume: capacitorOnResume,
  allowInsecureHttp: ALLOW_INSECURE_HTTP,
  refreshLeewaySeconds: REFRESH_LEEWAY_SECONDS,
  debug: DEMO_MODE,
})
```

### Capacitor adapter: [`src/lib/capacitor.ts`](./src/lib/capacitor.ts)

The package is framework-neutral, so the Capacitor code lives in this app. Copy the file into yours and install what it uses:

```sh
npm install @aparajita/capacitor-secure-storage @capacitor/app @capacitor/device
npx cap sync
```

- `capacitorSecureStorage()` uses [`@aparajita/capacitor-secure-storage`](https://github.com/aparajita/capacitor-secure-storage): the Keychain on iOS, the Keystore on Android. To use something else, pass any object with async `get`, `set` and `remove`.
- `capacitorDeviceInfo()` fills in the device details shown in the session list.
- `capacitorOnResume` refreshes when the app returns to the foreground.

`pnpm test` checks that the storage adapter returns the token exactly as it was stored.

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
2. **Session restore.** Kill the app and open it again. It goes straight to Notes.
3. **Silent refresh.** Open Debug and watch the countdown. The log shows a `proactive` refresh before it reaches zero.
4. **Force refresh.** Tap **Force refresh**. The log shows a `manual` refresh and the countdown restarts.
5. **Parallel requests.** Tap **Fire 5 parallel requests**. All five return 200, with at most one refresh between them (usually none while the token is fresh).
6. **Revoke a device.** Sign in on a second simulator or emulator. On the first, open **Devices** and tap **Revoke** on the other one. On the second, reload Notes: it shows **Your session ended**. You can also revoke in the admin panel under *Mobile Sessions*.
7. **Password change.** Change the user's password in the admin panel. The app is signed out the next time it talks to the server.
8. **Stolen token replay.** Below.

### Stolen token replay

This plays an attacker who copied the refresh token.

1. In the app, open Debug and tap **Copy token**.
2. Tap **Force refresh**. The copied token is now old.
3. From `examples/capacitor`, replay it. The script waits 31 seconds, because the previous token is still accepted for 30 (to cover lost responses).

```sh
# iOS simulator (reads the simulator's clipboard)
../replay-attack.sh "$(xcrun simctl pbpaste booted)"

# Android emulator, with clipboard sharing on, or a browser: reads the Mac clipboard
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
| `The Capacitor CLI requires NodeJS >=24.0.0` | Switch to Node 24 (`nvm use 24`) |
| Android: `Mixed Content: The page at 'https://localhost/' ... requested an insecure resource 'http://10.0.2.2:3000/...'` | Set `VITE_ALLOW_INSECURE_HTTP=true` in `.env.local` and run `pnpm sync`, see [Android emulator](#android-emulator) |
| "Can't reach the server" | Is `pnpm dev` running? Check the API address shown on the sign-in screen or in Settings. Run `pnpm sync` after editing `.env.local` |
| Android phone cannot connect | Use `adb reverse`, see [Physical device](#physical-device) |
| Sign in fails with the right password | Run `pnpm seed` in the repository root. Changing `SEED_*` later does not change existing accounts |
| Sign in fails after several wrong tries | The account locks for 10 minutes, or the rate limit applies. Wait, or unlock the user in the admin panel |
| No Debug tab or Fill buttons | Set `VITE_DEMO_MODE=true` (and the `VITE_DEMO_USER_*` values), then `pnpm sync` |
| Browser build blocked by CORS | Add its origin to `allowedOrigins` in `dev/payload.config.ts` |
| `cap sync` warns a plugin "is built for Capacitor 8" | Expected with these plugin versions |

## Tested

Tested for this folder, with a fresh install from npm:

- Type check, `vite build`, `cap sync` (iOS and Android) and an Android debug build with Gradle
- `cap sync android` with `VITE_ALLOW_INSECURE_HTTP` set and unset: the `http` scheme and cleartext settings are written to the Android project and taken out again
- On an iOS 26.5 simulator: sign in, notes, session restore after killing the app, parallel requests, and the stolen token replay through to "Your session ended"

The same Capacitor demo app, in the plugin's development repository, was also run on physical phones (debug builds against a server on the LAN): an iPhone 15 Pro Max on iOS 27 (sign in, silent refresh, session restore, revoking another device) and a Galaxy Z Fold5 on Android 17 (sign in, silent refresh, the stolen token replay, parallel requests, session restore). Setup: [Physical devices on your LAN](https://aaronksaunders.github.io/payload-plugin-mobile-auth/recipes/physical-devices).

## Links

- [Plugin documentation](https://aaronksaunders.github.io/payload-plugin-mobile-auth/)
- [npm package](https://www.npmjs.com/package/@clearlyinnovative/payload-plugin-mobile-auth)
- [Expo example](../expo)
- [Video walkthrough](https://youtu.be/oAGkUhTJlA0)
- [Capacitor docs](https://capacitorjs.com/docs)
