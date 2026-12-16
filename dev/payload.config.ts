import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { buildConfig } from 'payload'
import { mobileAuth } from '@clearlyinnovative/payload-plugin-mobile-auth'
import { Admins } from './collections/Admins'
import { Notes } from './collections/Notes'
import { Users } from './collections/Users'

const dirname = path.dirname(fileURLToPath(import.meta.url))
// Tells the Payload CLI where the app lives (used by generate:importmap).
process.env.ROOT_DIR ||= dirname

// Set MOBILE_AUTH_ACCESS_TTL=60 in dev/.env to watch the example apps refresh. Unset: 15 minutes.
const accessTokenExpiration = Number(process.env.MOBILE_AUTH_ACCESS_TTL) || 900

export default buildConfig({
  secret: process.env.PAYLOAD_SECRET || '',
  admin: { user: Admins.slug, importMap: { baseDir: path.resolve(dirname) } },
  collections: [Admins, Users, Notes],
  db: sqliteAdapter({ client: { url: process.env.DATABASE_URI || `file:${path.resolve(dirname, 'dev.db')}` } }),
  typescript: { outputFile: path.resolve(dirname, 'payload-types.ts') },
  plugins: [
    mobileAuth({
      accessTokenExpiration,
      // The origins of the Capacitor WebView, plus the Vite dev server of examples/capacitor.
      // (React Native apps send no Origin header, so CORS does not apply to examples/expo.)
      allowedOrigins: [
        'capacitor://localhost',
        'ionic://localhost',
        'http://localhost',
        'https://localhost',
        'http://localhost:5173',
      ],
    }),
  ],
})
