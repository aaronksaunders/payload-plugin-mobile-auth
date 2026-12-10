import type { Access, CollectionConfig } from 'payload'

const isStaff = (user: { collection?: string } | null) => user?.collection === 'admins'

// Owner-only. Works for cookie sessions and for mobile Bearer tokens alike (both set req.user).
const ownerOnly: Access = ({ req: { user } }) => {
  if (!user) return false
  if (isStaff(user)) return true
  return { owner: { equals: user.id } }
}

/** Sample data for the apps in examples/. Not part of the plugin. */
export const Notes: CollectionConfig = {
  slug: 'notes',
  admin: { useAsTitle: 'title', defaultColumns: ['title', 'owner', 'updatedAt'] },
  access: { read: ownerOnly, update: ownerOnly, delete: ownerOnly, create: ({ req: { user } }) => Boolean(user) },
  hooks: {
    beforeValidate: [
      ({ data, req, operation }) => {
        // The owner always comes from the caller, never from the request body.
        if (operation === 'create' && req.user && req.user.collection === 'users') return { ...data, owner: req.user.id }
        if (operation === 'update' && data && !isStaff(req.user)) {
          const { owner: _ignored, ...rest } = data
          return rest
        }
        return data
      },
    ],
  },
  fields: [
    { name: 'title', type: 'text', required: true },
    { name: 'body', type: 'textarea' },
    { name: 'owner', type: 'relationship', relationTo: 'users', required: true, admin: { readOnly: true } },
  ],
}
