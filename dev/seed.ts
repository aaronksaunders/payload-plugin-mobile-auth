/**
 * Creates one admin and one app user from the SEED_* variables in dev/.env.
 * Safe to run again: existing accounts are left as they are.
 */
import { getPayload } from 'payload'
import config from './payload.config'

const need = (k: string) => {
  const v = process.env[k]
  if (!v) throw new Error(`Missing ${k}. Copy dev/.env.example to dev/.env and fill it in.`)
  return v
}

async function main() {
  const accounts = [
    { collection: 'admins', email: need('SEED_ADMIN_EMAIL'), password: need('SEED_ADMIN_PASSWORD') },
    { collection: 'users', email: need('SEED_USER_EMAIL'), password: need('SEED_USER_PASSWORD') },
  ] as const
  const payload = await getPayload({ config })
  for (const { collection, email, password } of accounts) {
    const found = await payload.find({ collection: collection as never, where: { email: { equals: email.toLowerCase() } }, overrideAccess: true })
    if (!found.docs.length) await payload.create({ collection: collection as never, data: { email, password } as never, overrideAccess: true })
    console.log(`${found.docs.length ? 'Exists' : 'Created'}: ${collection} account`)
  }
  process.exit(0)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
