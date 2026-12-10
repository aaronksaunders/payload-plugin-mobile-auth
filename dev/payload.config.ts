import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { buildConfig } from 'payload'
import { mobileAuth } from 'payload-plugin-mobile-auth'
import { Admins } from './collections/Admins'
import { Users } from './collections/Users'

const dirname = path.dirname(fileURLToPath(import.meta.url))
// Tells the Payload CLI where the app lives (used by generate:importmap).
process.env.ROOT_DIR ||= dirname

export default buildConfig({
  secret: process.env.PAYLOAD_SECRET || '',
  admin: { user: Admins.slug, importMap: { baseDir: path.resolve(dirname) } },
  collections: [Admins, Users],
  db: sqliteAdapter({ client: { url: process.env.DATABASE_URI || `file:${path.resolve(dirname, 'dev.db')}` } }),
  typescript: { outputFile: path.resolve(dirname, 'payload-types.ts') },
  plugins: [mobileAuth()],
})
