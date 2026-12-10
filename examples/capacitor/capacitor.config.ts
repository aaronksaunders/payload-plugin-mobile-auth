import type { CapacitorConfig } from '@capacitor/cli'
import { loadEnv } from 'vite'

// DEVELOPMENT ONLY. Never ship a build that was synced with this switch on.
// The local backend is plain http://, and the Android WebView's default origin (https://localhost) blocks
// requests to it as mixed content. With VITE_ALLOW_INSECURE_HTTP=true in .env.local (the same switch that
// lets the client use an http:// baseUrl, see .env.example), the Android WebView is served from
// http://localhost and cleartext traffic is permitted. For a release build, remove the variable and run
// `cap sync` again: the CLI then takes both settings back out of the Android project.
const env = loadEnv('production', process.cwd(), 'VITE_')
const devHttp = env.VITE_ALLOW_INSECURE_HTTP === 'true'

const config: CapacitorConfig = {
  appId: 'dev.payloadmobileauth.demo',
  appName: 'Mobile Auth',
  webDir: 'dist',
  backgroundColor: '#0B1220',
  ios: { contentInset: 'never' },
  ...(devHttp ? { server: { androidScheme: 'http', cleartext: true } } : {}),
}

export default config
