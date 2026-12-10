import { Capacitor } from '@capacitor/core'

const env = import.meta.env

export const PLATFORM = Capacitor.getPlatform() // 'web' | 'ios' | 'android'
export const IS_NATIVE = Capacitor.isNativePlatform()

function defaultApiUrl(): string {
  // Android emulator reaches the host machine at 10.0.2.2; web and iOS simulator use localhost.
  const port = (env.VITE_API_PORT as string | undefined) || '3000'
  return PLATFORM === 'android' ? `http://10.0.2.2:${port}` : `http://localhost:${port}`
}

export const API_URL: string = ((env.VITE_API_URL as string | undefined) || defaultApiUrl()).replace(/\/+$/, '')
export const DEMO_MODE = env.VITE_DEMO_MODE === 'true'
/** Plain http:// to the backend is only allowed in dev builds or when explicitly enabled for the demo. */
export const ALLOW_INSECURE_HTTP = env.DEV || env.VITE_ALLOW_INSECURE_HTTP === 'true'
export const REFRESH_LEEWAY_SECONDS = Number(env.VITE_REFRESH_LEEWAY) > 0 ? Number(env.VITE_REFRESH_LEEWAY) : 60
