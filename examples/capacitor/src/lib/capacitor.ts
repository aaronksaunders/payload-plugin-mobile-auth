import type { DeviceInfo, TokenStorage } from '@clearlyinnovative/payload-plugin-mobile-auth/client'

/**
 * Capacitor adapters for @clearlyinnovative/payload-plugin-mobile-auth. Copy this file into your app and install:
 *   @aparajita/capacitor-secure-storage @capacitor/app @capacitor/device
 */

export interface CapacitorSecureStorageOptions {
  /** Keychain/Keystore key prefix. Default 'mobileAuth_'. Must be non-blank. */
  prefix?: string
}

export function capacitorSecureStorage(opts: CapacitorSecureStorageOptions = {}): TokenStorage {
  let ready: Promise<typeof import('@aparajita/capacitor-secure-storage')> | null = null
  const load = () => {
    ready ??= (async () => {
      const mod = await import('@aparajita/capacitor-secure-storage')
      const { SecureStorage, KeychainAccess } = mod
      await SecureStorage.setKeyPrefix(opts.prefix ?? 'mobileAuth_')
      // iOS: never sync to iCloud Keychain; item stays on this device and out of backups/migration.
      await SecureStorage.setSynchronize(false)
      await SecureStorage.setDefaultKeychainAccess(KeychainAccess.afterFirstUnlockThisDeviceOnly)
      return mod
    })()
    return ready
  }
  return {
    async get(key) {
      const { SecureStorage } = await load()
      const v = await SecureStorage.getItem(key)
      return v ?? null
    },
    async set(key, value) {
      const { SecureStorage } = await load()
      // setItem/getItem are the raw-string pair. Do not mix with set(): set() JSON-encodes the value,
      // so getItem() would return it wrapped in quotes and the refresh token would no longer decrypt.
      // Sync (iCloud) and keychain access come from setSynchronize(false) / setDefaultKeychainAccess above.
      await SecureStorage.setItem(key, value)
    },
    async remove(key) {
      const { SecureStorage } = await load()
      await SecureStorage.remove(key, false)
    },
  }
}

export function capacitorDeviceInfo(opts: { appVersion?: string } = {}): () => Promise<DeviceInfo> {
  return async () => {
    const { Device } = await import('@capacitor/device')
    const info = await Device.getInfo()
    let appVersion = opts.appVersion
    if (!appVersion) {
      try {
        const { App } = await import('@capacitor/app')
        appVersion = (await App.getInfo()).version
      } catch {
        /* web or unavailable */
      }
    }
    const model = info.model
    return {
      label: [info.name, model].filter(Boolean).join(' ') || model,
      platform: info.platform,
      deviceModel: model,
      osVersion: info.osVersion,
      appVersion,
    }
  }
}

/** Matches MobileAuthClientOptions.onResume. Fires when the app returns to the foreground. */
export const capacitorOnResume = (cb: () => void): (() => void) => {
  let handle: { remove: () => Promise<void> } | null = null
  let cancelled = false
  void import('@capacitor/app').then(async ({ App }) => {
    const h = await App.addListener('appStateChange', (state) => {
      if (state.isActive) cb()
    })
    if (cancelled) void h.remove()
    else handle = h
  })
  return () => {
    cancelled = true
    void handle?.remove()
  }
}
