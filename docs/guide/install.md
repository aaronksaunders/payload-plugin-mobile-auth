# Install

```sh
pnpm add @clearlyinnovative/payload-plugin-mobile-auth
```

`npm install` and `yarn add` work too.

::: tip Moving from `payload-plugin-mobile-auth`?
Until 0.2.1 the package was published without a scope. See [0.3.0 in the changelog](/changelog#_0-3-0) for the three steps.
:::

Install it on your server and, if you use the [JavaScript client](/guide/client), in your mobile app. The server needs `payload` 3.94 or later, which a Payload project already has. It is an optional peer dependency, so a mobile app does not download Payload: it gets only this package and `jose`.

## Compatibility

| | |
| --- | --- |
| Payload | `^3.94.0` (tested with 3.94.2) |
| Node.js | 20.9 or later (tested with 22) for the server and the client. The Capacitor 9 CLI in your app project needs Node.js 24 or later |
| Database | SQLite, PostgreSQL and MongoDB ([details](/guide/databases)) |
| Mobile app | Any app that can send HTTP requests. Adapters to copy for [Capacitor](/recipes/capacitor) (tried with Capacitor 9) and [Expo](/recipes/expo) (tried with Expo SDK 58) |
| Devices | iOS simulator and Android emulator; physical iPhone 15 Pro Max (iOS 27) and Galaxy Z Fold5 (Android 17) |

Next: [Server setup](/guide/server-setup).
