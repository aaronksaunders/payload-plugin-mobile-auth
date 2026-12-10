/**
 * The database the test suite runs against, chosen with TEST_DB=sqlite|postgres|mongodb (default sqlite).
 * Every boot() gets its own new database, which is dropped again on payload.destroy().
 */
import { randomBytes } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mongooseAdapter } from '@payloadcms/db-mongodb'
import { postgresAdapter } from '@payloadcms/db-postgres'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import type { Payload } from 'payload'

export type TestDb = 'sqlite' | 'postgres' | 'mongodb'

export const TEST_DB = (process.env.TEST_DB || 'sqlite') as TestDb
if (!['sqlite', 'postgres', 'mongodb'].includes(TEST_DB)) throw new Error(`TEST_DB must be sqlite, postgres or mongodb, not "${TEST_DB}"`)

/** No default on purpose: the suite never connects to a server you did not name. */
function serverUrl(name: 'TEST_POSTGRES_URL' | 'TEST_MONGODB_URL'): URL {
  const v = process.env[name]
  if (!v) throw new Error(`TEST_DB=${TEST_DB} needs ${name}, pointing at a throwaway server`)
  return new URL(v)
}

/**
 * Whether beginTransaction() gives a real transaction with this setup. The MongoDB adapter only does when the
 * connection string names a replica set. SQLite only does when `transactionOptions` is set.
 */
export function expectsTransactions(sqliteTransactionOptions?: unknown): boolean {
  if (TEST_DB === 'sqlite') return Boolean(sqliteTransactionOptions)
  if (TEST_DB === 'mongodb') return serverUrl('TEST_MONGODB_URL').searchParams.has('replicaSet')
  return true
}

export function testAdapter(transactionOptions?: any) {
  const name = `mobile_auth_test_${randomBytes(8).toString('hex')}`
  if (TEST_DB === 'postgres') {
    const url = serverUrl('TEST_POSTGRES_URL')
    url.pathname = `/${name}` // the adapter creates it
    return postgresAdapter({ pool: { connectionString: url.toString() }, ...(transactionOptions ? { transactionOptions } : {}) })
  }
  if (TEST_DB === 'mongodb') {
    const url = serverUrl('TEST_MONGODB_URL')
    url.pathname = `/${name}`
    // A user in the URL authenticates against the path database unless told otherwise.
    if (url.username && !url.searchParams.has('authSource')) url.searchParams.set('authSource', 'admin')
    // ensureIndexes: have collections and indexes in place before the first transaction touches them.
    return mongooseAdapter({ url: url.toString(), ensureIndexes: true, ...(transactionOptions ? { transactionOptions } : {}) })
  }
  const dir = mkdtempSync(join(tmpdir(), 'mobile-auth-'))
  return sqliteAdapter({ client: { url: `file:${join(dir, 'test.db')}` }, ...(transactionOptions ? { transactionOptions } : {}) })
}

/** Makes payload.destroy() also remove the database this instance created on a server. */
export function dropDatabaseOnDestroy(payload: Payload): void {
  if (TEST_DB === 'sqlite') return
  const destroy = payload.destroy.bind(payload)
  payload.destroy = async () => {
    const db = payload.db as any
    if (TEST_DB === 'mongodb') {
      await db.connection.dropDatabase()
      await destroy()
      return
    }
    const pool = db.pool
    const name = new URL(db.poolOptions.connectionString).pathname.slice(1)
    await destroy()
    await pool.end() // the adapter leaves the pool open
    const admin = new db.pg.Pool({ connectionString: serverUrl('TEST_POSTGRES_URL').toString() })
    try {
      await admin.query(`DROP DATABASE "${name}"`)
    } finally {
      await admin.end()
    }
  }
}

// ---------- direct writes that bypass Payload, to set up states the API refuses to create ----------

export async function clearBindingIds(payload: Payload): Promise<void> {
  const db = payload.db as any
  if (TEST_DB === 'sqlite') await db.drizzle.$client.execute({ sql: 'UPDATE mobile_sessions SET binding_id = NULL' })
  else if (TEST_DB === 'postgres') await db.pool.query('UPDATE mobile_sessions SET binding_id = NULL')
  else await db.collections['mobile-sessions'].collection.updateMany({}, { $set: { bindingId: null } })
}

/** Call before creating a session that should reuse the deleted id `id`. Only Postgres can arrange this up front. */
export async function prepareIdReuse(payload: Payload, id: string): Promise<void> {
  if (TEST_DB !== 'postgres') return
  await (payload.db as any).pool.query(`SELECT setval(pg_get_serial_sequence('mobile_sessions', 'id'), $1, false)`, [Number(id)])
}

/** Moves the session row `from` to the id `to`. */
export async function changeSessionId(payload: Payload, from: string | number, to: string): Promise<void> {
  const db = payload.db as any
  if (TEST_DB === 'sqlite') {
    await db.drizzle.$client.execute({ sql: 'UPDATE mobile_sessions SET id = ? WHERE id = ?', args: [Number(to), from] })
  } else if (TEST_DB === 'mongodb') {
    // _id is immutable: copy the document under the new id, then delete the original.
    const sessions = db.collections['mobile-sessions'].collection
    const ObjectId = db.connection.base.Types.ObjectId
    const doc = await sessions.findOne({ _id: new ObjectId(String(from)) })
    await sessions.insertOne({ ...doc, _id: new ObjectId(to) })
    await sessions.deleteOne({ _id: doc._id })
  } else {
    throw new Error('postgres: use prepareIdReuse')
  }
}
