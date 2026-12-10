import { createMobileAuthClient } from 'payload-plugin-mobile-auth/client'
import { capacitorDeviceInfo, capacitorOnResume, capacitorSecureStorage } from 'payload-plugin-mobile-auth/client/capacitor'
import { ALLOW_INSECURE_HTTP, API_URL, DEMO_MODE, REFRESH_LEEWAY_SECONDS } from './config'

/** "Chrome on macOS" from the user agent, for web sessions that have no device name. */
export function webLabel(ua = navigator.userAgent): string {
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser'
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Mac OS X|Macintosh/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : 'unknown OS'
  return `${browser} on ${os}`
}
const nativeDevice = capacitorDeviceInfo()
const device = async () => {
  const d = await nativeDevice()
  return d.platform === 'web' ? { ...d, label: webLabel() } : d
}

export const client = createMobileAuthClient({
  baseUrl: API_URL,
  storage: capacitorSecureStorage(),
  device,
  onResume: capacitorOnResume,
  allowInsecureHttp: ALLOW_INSECURE_HTTP,
  refreshLeewaySeconds: REFRESH_LEEWAY_SECONDS,
  debug: DEMO_MODE,
})
