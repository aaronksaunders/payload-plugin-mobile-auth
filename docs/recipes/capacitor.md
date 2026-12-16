# Capacitor

The Capacitor 9 CLI (`npx cap ...`) needs Node.js 24 or later.

The package has no built-in Capacitor adapter, but the example app has one in a single file. Install the package, a third-party secure storage plugin and the two Capacitor plugins the adapter uses:

```sh
npm install @clearlyinnovative/payload-plugin-mobile-auth @aparajita/capacitor-secure-storage @capacitor/app @capacitor/device
npx cap sync
```

Copy [`capacitor.ts`](https://github.com/aaronksaunders/payload-plugin-mobile-auth/blob/main/examples/capacitor/src/lib/capacitor.ts) from the example into your app, then create the client:

```ts
// auth.ts
import { createMobileAuthClient } from '@clearlyinnovative/payload-plugin-mobile-auth/client'
import { capacitorDeviceInfo, capacitorOnResume, capacitorSecureStorage } from './capacitor'

export const auth = createMobileAuthClient({
  baseUrl: 'https://cms.example.com',
  storage: capacitorSecureStorage({ prefix: 'myApp_' }),
  device: capacitorDeviceInfo(),
  onResume: capacitorOnResume,
})
```

- `capacitorSecureStorage` stores the token in the iOS Keychain or with the Android Keystore, with iCloud sync off and the item kept on this device.
- `capacitorDeviceInfo({ appVersion })` fills in the device details shown in the session list.
- `capacitorOnResume` refreshes when the app returns to the foreground.

In a browser build there is no secure storage: the token ends up in `localStorage`, readable by any script on the page.

## Local development

In development, the Android emulator reaches your computer at `10.0.2.2`; the iOS simulator uses `localhost`. The client accepts plain `http://` for both:

```ts
import { Capacitor } from '@capacitor/core'

const devUrl = Capacitor.getPlatform() === 'android' ? 'http://10.0.2.2:3000' : 'http://localhost:3000'

// in createMobileAuthClient({ ... })
baseUrl: import.meta.env.DEV ? devUrl : 'https://cms.example.com', // import.meta.env.DEV is Vite's; use your bundler's equivalent
```

On Android that is not enough. The WebView serves your app from `https://localhost`, so it blocks requests to an `http://` server as mixed content, and Android blocks cleartext traffic. For development, serve the app from `http://localhost` and allow cleartext, in `capacitor.config.ts`:

```ts
// capacitor.config.ts
import type { CapacitorConfig } from '@capacitor/cli'

// DEVELOPMENT ONLY: set CAP_DEV_HTTP=true only on your own machine.
const devHttp = process.env.CAP_DEV_HTTP === 'true'

const config: CapacitorConfig = {
  appId: 'com.example.app',
  appName: 'My App',
  webDir: 'dist',
  ...(devHttp ? { server: { androidScheme: 'http', cleartext: true } } : {}),
}

export default config
```

```sh
CAP_DEV_HTTP=true npx cap sync android
```

> [!WARNING]
> **Do not ship a build made with `androidScheme: 'http'` and `cleartext: true`.** They let the app send unencrypted traffic to any host, and changing the scheme changes the WebView's origin, so data the WebView stored (such as `localStorage`) does not carry over. `cap sync` writes them into the Android project (it edits `AndroidManifest.xml`). Before a release build, run `npx cap sync android` again without `CAP_DEV_HTTP`, which takes them back out, and use an `https://` `baseUrl`.

The plugin's default `allowedOrigins` include both `http://localhost` and `https://localhost`, so the server needs no change. iOS needs none of this.

On a physical device, `localhost` is the device itself, so use your server's HTTPS URL. To reach a development server by its LAN address over plain `http://`, also set `allowInsecureHttp: true` in development builds.

See the complete [Capacitor example app](https://github.com/aaronksaunders/payload-plugin-mobile-auth/tree/main/examples/capacitor).
