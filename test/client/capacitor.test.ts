import { describe, expect, it, vi } from 'vitest'

// Fake that behaves like @aparajita/capacitor-secure-storage: set() JSON-encodes, getItem()/setItem() are raw strings.
const store = new Map<string, string>()
vi.mock('@aparajita/capacitor-secure-storage', () => ({
  KeychainAccess: { afterFirstUnlockThisDeviceOnly: 3 },
  SecureStorage: {
    setKeyPrefix: async () => {},
    setSynchronize: async () => {},
    setDefaultKeychainAccess: async () => {},
    set: async (k: string, v: unknown) => void store.set(k, JSON.stringify(v)),
    setItem: async (k: string, v: string) => void store.set(k, v),
    getItem: async (k: string) => store.get(k) ?? null,
    get: async (k: string) => (store.has(k) ? JSON.parse(store.get(k)!) : null),
    remove: async (k: string) => store.delete(k),
  },
}))

describe('capacitorSecureStorage', () => {
  it('round-trips the refresh token byte-for-byte (no JSON quotes)', async () => {
    const { capacitorSecureStorage } = await import('../../src/client/capacitor.js')
    const s = capacitorSecureStorage()
    const token = 'v1.AbC-_123xyz'
    await s.set('mobileAuth.refreshToken', token)
    expect(await s.get('mobileAuth.refreshToken')).toBe(token)
    await s.remove('mobileAuth.refreshToken')
    expect(await s.get('mobileAuth.refreshToken')).toBeNull()
  })
})
