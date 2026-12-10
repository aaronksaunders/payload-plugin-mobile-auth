import { Platform } from 'react-native'

// Expo only inlines EXPO_PUBLIC_* variables when they are written out in full like this.
const env = {
  apiUrl: process.env.EXPO_PUBLIC_API_URL,
  apiPort: process.env.EXPO_PUBLIC_API_PORT,
  demoMode: process.env.EXPO_PUBLIC_DEMO_MODE,
  allowInsecureHttp: process.env.EXPO_PUBLIC_ALLOW_INSECURE_HTTP,
  refreshLeeway: process.env.EXPO_PUBLIC_REFRESH_LEEWAY,
}

function defaultApiUrl(): string {
  // The Android emulator reaches the host machine at 10.0.2.2; the iOS simulator uses localhost.
  const port = env.apiPort || '3000'
  return Platform.OS === 'android' ? `http://10.0.2.2:${port}` : `http://localhost:${port}`
}

export const API_URL = (env.apiUrl || defaultApiUrl()).replace(/\/+$/, '')
export const DEMO_MODE = env.demoMode === 'true'
/** Plain http:// to the backend is only allowed in dev builds or when explicitly enabled for the demo. */
export const ALLOW_INSECURE_HTTP = __DEV__ || env.allowInsecureHttp === 'true'
export const REFRESH_LEEWAY_SECONDS = Number(env.refreshLeeway) > 0 ? Number(env.refreshLeeway) : 60
