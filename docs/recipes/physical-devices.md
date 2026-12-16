# Physical devices on your LAN

A phone cannot reach `localhost` on your computer: there, `localhost` is the phone itself. To test a development build on a real device against a server on your computer, serve on your LAN address.

## Server

Listen on all interfaces and note your computer's LAN IP (for example `192.168.1.20`):

```sh
next dev -H 0.0.0.0 -p 3000
```

No CORS change is needed. The app's WebView origin is still `capacitor://localhost` (iOS) or `https://localhost` (Android), which are in the plugin's default `allowedOrigins`.

## Client

Point the client at the LAN address in development builds, and allow plain `http://` there only:

```ts
export const auth = createMobileAuthClient({
  baseUrl: import.meta.env.DEV ? 'http://192.168.1.20:3000' : 'https://cms.example.com',
  allowInsecureHttp: import.meta.env.DEV,
  storage,
})
```

## Android

Android blocks plain `http://` and, from Android 17 (targetSdk 37), requests to LAN addresses. In a **debug-only** manifest and network config (`android/app/src/debug/`):

```xml
<!-- android/app/src/debug/AndroidManifest.xml -->
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <uses-permission android:name="android.permission.ACCESS_LOCAL_NETWORK" />
    <application android:networkSecurityConfig="@xml/network_security_config" />
</manifest>
```

```xml
<!-- android/app/src/debug/res/xml/network_security_config.xml -->
<network-security-config>
    <base-config cleartextTrafficPermitted="true" />
</network-security-config>
```

`ACCESS_LOCAL_NETWORK` is a runtime permission. Grant it once after installing the debug build:

```sh
adb shell pm grant com.example.app android.permission.ACCESS_LOCAL_NETWORK
```

Without it, requests fail with `net::ERR_LOCAL_NETWORK_PERMISSION_MISSING`, which `fetch` reports as a network error.

## iOS

iOS asks once whether the app may find devices on your local network: tap **Allow**. IP addresses are exempt from App Transport Security, so plain `http://` to a LAN IP works in development builds. Set your own team under **Signing & Capabilities** in Xcode to install on the device.

## Release builds

Release builds keep none of this: no cleartext, no local network permission, and an `https://` `baseUrl`.
