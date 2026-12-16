import * as SecureStore from 'expo-secure-store'
import type { TokenStorage } from '@clearlyinnovative/payload-plugin-mobile-auth/client'

/**
 * TokenStorage backed by the iOS Keychain and the Android Keystore.
 * SecureStore keys may only contain letters, digits, ".", "-" and "_".
 */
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
