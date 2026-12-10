import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'dev.payloadmobileauth.demo',
  appName: 'Mobile Auth',
  webDir: 'dist',
  backgroundColor: '#0B1220',
  ios: { contentInset: 'never' },
  // Demo only: the WebView origin is https://localhost and the local backend is plain http.
  android: { allowMixedContent: true },
}

export default config
