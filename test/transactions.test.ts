import { describe, expect, it } from 'vitest'
import { boot } from './helpers.js'
import { deriveKeys } from '../src/crypto/keys.js'
import { decryptRefreshToken } from '../src/crypto/refreshToken.js'
import { SECRET } from './helpers.js'
import { expectsTransactions, TEST_DB } from './db.js'
const dec = (t: string) => {
  const r = decryptRefreshToken(deriveKeys(SECRET).refresh, t)
  if (!r) throw new Error('refresh token did not decrypt')
  return r
}

describe('d2. with transactionOptions set', () => {
  it('refresh + five parallel refreshes also work when transactionOptions is passed to the adapter', async () => {
    const T = await boot({ key: 'tx', plugin: { rateLimit: false }, transactionOptions: {} })
    try {
      const id = await T.payload.db.beginTransaction()
      console.log(`[note] ${TEST_DB} with transactionOptions beginTransaction() => ${id === null ? 'null' : 'id (real transaction)'}`)
      expect(id !== null).toBe(expectsTransactions({}))
      if (id) await T.payload.db.rollbackTransaction(id)
      const l = await T.login()
      const rs = await Promise.all([1, 2, 3, 4, 5].map(() => T.call('post', '/users/mobile/refresh', { body: { refreshToken: l.json.refreshToken } })))
      expect(rs.map((r) => r.status)).toEqual([200, 200, 200, 200, 200])
      expect(new Set(rs.map((r) => JSON.stringify(dec(r.json.refreshToken)))).size).toBe(1)
    } finally {
      await T.payload.destroy()
    }
  })
})

