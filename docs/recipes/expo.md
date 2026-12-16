# Expo (React Native)

The package has no built-in Expo adapter, but one is only a few lines on top of `expo-secure-store`. Install the package, the storage module and the two Expo modules used for device details:

```sh
npm install @clearlyinnovative/payload-plugin-mobile-auth
npx expo install expo-secure-store expo-device expo-constants
```

Add the storage adapter to your app:

```ts
// secureStorage.ts
import * as SecureStore from 'expo-secure-store'
import type { TokenStorage } from '@clearlyinnovative/payload-plugin-mobile-auth/client'

// SecureStore keys may only contain letters, digits, ".", "-" and "_".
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

Then create the client:

```ts
// auth.ts
import Constants from 'expo-constants'
import * as Device from 'expo-device'
import { AppState, Platform } from 'react-native'
import { createMobileAuthClient, type DeviceInfo } from '@clearlyinnovative/payload-plugin-mobile-auth/client'
import { expoSecureStorage } from './secureStorage'

// In development, the Android emulator reaches your computer at 10.0.2.2; the iOS simulator uses localhost.
const devUrl = Platform.OS === 'android' ? 'http://10.0.2.2:3000' : 'http://localhost:3000'

/** Sent on login, so the session is recognisable in the session list. */
function deviceInfo(): DeviceInfo {
  const model = Device.modelName ?? undefined
  return {
    label: Device.deviceName || model || 'Expo app',
    platform: Platform.OS,
    deviceModel: model,
    osVersion: Device.osVersion ?? undefined,
    appVersion: Constants.expoConfig?.version,
  }
}

/** Calls back when the app returns to the foreground, so an expired token is refreshed at once. */
function onResume(callback: () => void): () => void {
  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') callback()
  })
  return () => subscription.remove()
}

export const auth = createMobileAuthClient({
  baseUrl: __DEV__ ? devUrl : 'https://cms.example.com',
  storage: expoSecureStorage({ prefix: 'myApp_' }),
  device: deviceInfo,
  onResume,
})
```

- `expoSecureStorage` stores the token in the iOS Keychain or encrypted with the Android Keystore.
- `deviceInfo` fills in the device details shown in the session list.
- `onResume` refreshes when the app returns to the foreground.

On a physical device, `localhost` is the device itself, so use your server's HTTPS URL. To reach a development server by its LAN address over plain `http://`, also set `allowInsecureHttp: __DEV__`.

`expo-secure-store` does not work in a web build, so this adapter is for iOS and Android only.

See the complete [Expo example app](https://github.com/aaronksaunders/payload-plugin-mobile-auth/tree/main/examples/expo).
