import type { Access, CollectionConfig, Field } from 'payload'
import type { ResolvedOptions } from '../options.js'
import { buildAdminRevokeEndpoint } from '../endpoints/adminRevoke.js'

const isAdmin: (adminSlug: string) => Access = () => ({ req }) => {
  const user = req.user as (Record<string, unknown> | null)
  if (!user) return false
  if (user._strategy === 'mobile-jwt') return false // a mobile token is never an admin
  return user.collection === (req.payload.config.admin?.user ?? 'users')
}

export function buildSessionsCollection(slug: string, authCollections: string[], opts?: ResolvedOptions): CollectionConfig {
  const now = opts?.now ?? Date.now
  const admin = isAdmin('')
  return {
    slug,
    admin: {
      useAsTitle: 'label',
      defaultColumns: ['user', 'label', 'platform', 'createdAt', 'refreshedAt', 'status', 'revokedReason'],
      components: { beforeListTable: ['@clearlyinnovative/payload-plugin-mobile-auth/admin#RevokeSelectedButton'] },
    },
    endpoints: opts ? [buildAdminRevokeEndpoint(opts)] : [],
    access: { read: admin, update: admin, delete: admin, create: () => false },
    timestamps: true,
    // No token or token hash is ever stored here.
    fields: ([
      {
        // Computed on read, never stored: Active / Revoked / Expired.
        name: 'status',
        type: 'text',
        virtual: true,
        admin: { readOnly: true },
        hooks: {
          afterRead: [
            ({ siblingData }) => {
              if (siblingData?.revokedAt) return 'Revoked'
              if (siblingData?.expiresAt && new Date(siblingData.expiresAt).getTime() <= now()) return 'Expired'
              return 'Active'
            },
          ],
        },
      },
      { name: 'user', type: 'relationship', relationTo: authCollections, required: true, index: true },
      { name: 'refreshCount', type: 'number', required: true, defaultValue: 0 },
      { name: 'refreshedAt', type: 'date', required: true },
      { name: 'expiresAt', type: 'date', required: true, index: true },
      { name: 'revokedAt', type: 'date' },
      {
        name: 'revokedReason',
        type: 'select',
        options: ['logout', 'user', 'admin', 'reuse', 'password-change'],
      },
      {
        // Binds a refresh token to this exact row (ids can be reused after a delete). An identifier, not token material.
        name: 'bindingId',
        type: 'text',
        admin: { hidden: true },
        access: { read: () => false, update: () => false },
        validate: (v: unknown, { operation }: { operation?: string }) => (operation === 'create' && !v ? 'Required' : true),
      },
      { name: 'label', type: 'text' },
      { name: 'platform', type: 'text' },
      { name: 'deviceModel', type: 'text' },
      { name: 'osVersion', type: 'text' },
      { name: 'appVersion', type: 'text' },
    ] as Field[]).map(lockField),
  }
}

/** Sessions are written only by the plugin (Local API, overrideAccess). Nobody edits them via REST or the admin UI. */
function lockField(f: Field): Field {
  const x = f as any
  return { ...x, access: { ...(x.access ?? {}), update: () => false }, admin: { ...(x.admin ?? {}), readOnly: true } } as Field
}
