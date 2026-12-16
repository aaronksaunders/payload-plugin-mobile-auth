import { AppState, Platform } from 'react-native'
import Constants from 'expo-constants'
import * as Device from 'expo-device'
import { createMobileAuthClient, type DeviceInfo } from '@clearlyinnovative/payload-plugin-mobile-auth/client'
import { ALLOW_INSECURE_HTTP, API_URL, DEMO_MODE, REFRESH_LEEWAY_SECONDS } from './config'
import { expoSecureStorage } from './secureStorage'

/** Sent on login, so the session is recognisable on the Devices screen. */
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

export const client = createMobileAuthClient({
  baseUrl: API_URL,
  storage: expoSecureStorage(),
  device: deviceInfo,
  onResume,
  allowInsecureHttp: ALLOW_INSECURE_HTTP,
  refreshLeewaySeconds: REFRESH_LEEWAY_SECONDS,
  debug: DEMO_MODE,
})
