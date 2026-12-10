import { Forbidden } from 'payload'
import type { Access, CollectionConfig, PayloadRequest } from 'payload'

// Returns a plain boolean (not an Access result) so it also fits `access.admin`.
const adminOnly = ({ req }: { req: PayloadRequest }): boolean => req.user?.collection === 'admins'

// Admins: everything. Mobile users: only their own document.
const adminOrSelf: Access = ({ req }) => {
  if (req.user?.collection === 'admins') return true
  if (req.user?.collection === 'users') return { id: { equals: req.user.id } }
  return false
}

/** Mobile app users. Mobile auth is added to this collection by the plugin. */
export const Users: CollectionConfig = {
  slug: 'users',
  admin: { useAsTitle: 'email' },
  auth: { maxLoginAttempts: 5, lockTime: 10 * 60 * 1000 },
  access: {
    admin: adminOnly,
    create: adminOnly,
    read: adminOrSelf,
    update: adminOrSelf,
    delete: adminOrSelf,
    unlock: adminOnly,
  },
  hooks: {
    // A stolen short-lived mobile access token must not be upgradable to a permanent takeover:
    // password/email changes are refused on mobile Bearer auth. Use the admin panel or forgot/reset-password.
    beforeChange: [
      ({ data, originalDoc, operation, req }) => {
        if (operation !== 'update') return data
        if ((req.user as { _strategy?: string } | null)?._strategy !== 'mobile-jwt') return data
        const changesEmail = data?.email !== undefined && data.email !== originalDoc?.email
        if (data?.password !== undefined || changesEmail) throw new Forbidden(req.t)
        return data
      },
    ],
  },
  fields: [
    {
      name: 'role',
      type: 'select',
      options: ['user', 'admin'],
      defaultValue: 'user',
      required: true,
      saveToJWT: true,
      // Informational for app users. Admin-panel access is the separate `admins` collection.
      access: { update: ({ req }) => req.user?.collection === 'admins' },
    },
  ],
}
