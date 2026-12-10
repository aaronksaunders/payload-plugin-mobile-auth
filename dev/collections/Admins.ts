import type { CollectionConfig, PayloadRequest } from 'payload'

// Returns a plain boolean (not an Access result) so it also fits `access.admin`.
const adminOnly = ({ req }: { req: PayloadRequest }): boolean => req.user?.collection === 'admins'

/**
 * Staff who use the Payload admin panel. Kept separate from `users` on purpose:
 * the plugin's mobile-sessions collection is readable/revocable only by users of
 * `config.admin.user` (this collection) signed in with a normal Payload login.
 * Mobile app users (`users`) can never see or revoke other people's sessions.
 */
export const Admins: CollectionConfig = {
  slug: 'admins',
  admin: { useAsTitle: 'email' },
  auth: { maxLoginAttempts: 5, lockTime: 10 * 60 * 1000 },
  access: {
    admin: adminOnly,
    create: adminOnly,
    read: adminOnly,
    update: adminOnly,
    delete: adminOnly,
    unlock: adminOnly,
  },
  fields: [],
}
