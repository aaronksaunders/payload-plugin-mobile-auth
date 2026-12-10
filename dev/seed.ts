/**
 * Creates one admin, one app user (two if SEED_USER_2_* is set) and a few sample notes,
 * using the SEED_* variables in dev/.env.
 * Safe to run again: existing accounts are left as they are, and notes are only added
 * to a user who has none.
 */
import { getPayload } from 'payload'
import config from './payload.config'

const need = (k: string) => {
  const v = process.env[k]
  if (!v) throw new Error(`Missing ${k}. Copy dev/.env.example to dev/.env and fill it in.`)
  return v
}

const sampleNotes = [
  [
    { title: 'Field trip', body: 'Bus leaves at 8:15 from the east lot. Pack lunches and a water bottle.' },
    { title: 'Permission slips', body: 'Remind the remaining families on Thursday. Due Friday.' },
    { title: 'Rain plan', body: 'If it storms, the pond walk moves indoors.' },
  ],
  [
    { title: 'Weekend hike', body: '6.2 miles. Start by 8:00 to beat the heat.' },
    { title: 'Gear checklist', body: 'Boots, water, headlamp, first-aid kit, rain shell.' },
  ],
]

async function main() {
  const admin = { email: need('SEED_ADMIN_EMAIL'), password: need('SEED_ADMIN_PASSWORD') }
  const users = [{ email: need('SEED_USER_EMAIL'), password: need('SEED_USER_PASSWORD') }]
  if (process.env.SEED_USER_2_EMAIL) users.push({ email: process.env.SEED_USER_2_EMAIL, password: need('SEED_USER_2_PASSWORD') })

  const payload = await getPayload({ config })

  const ensure = async (collection: 'admins' | 'users', { email, password }: { email: string; password: string }) => {
    const found = await payload.find({ collection: collection as never, where: { email: { equals: email.toLowerCase() } }, overrideAccess: true })
    const doc = found.docs[0] ?? (await payload.create({ collection: collection as never, data: { email, password } as never, overrideAccess: true }))
    console.log(`${found.docs.length ? 'Exists' : 'Created'}: ${collection} account`)
    return doc as { id: number | string }
  }

  await ensure('admins', admin)
  for (const [i, account] of users.entries()) {
    const user = await ensure('users', account)
    const existing = await payload.count({ collection: 'notes' as never, where: { owner: { equals: user.id } }, overrideAccess: true })
    if (existing.totalDocs) continue
    for (const note of sampleNotes[i]!) {
      await payload.create({ collection: 'notes' as never, data: { ...note, owner: user.id } as never, overrideAccess: true })
    }
    console.log(`Created: ${sampleNotes[i]!.length} sample notes`)
  }
  process.exit(0)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
