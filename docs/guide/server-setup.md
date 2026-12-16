# Server setup

> [!IMPORTANT]
> **Keep admins in a separate collection from your app users.**
> The plugin treats every user of `config.admin.user` who did not sign in with a mobile token as an admin, and an admin can read and revoke **every** row in `mobile-sessions`. If `admin.user` is the same collection your app users sign in to, any app user with a normal Payload cookie login counts as an admin.

```ts
// payload.config.ts
import { buildConfig } from 'payload'
import { mobileAuth } from '@clearlyinnovative/payload-plugin-mobile-auth'

export default buildConfig({
  // ...your db, secret, etc.
  admin: { user: 'admins' },
  collections: [
    {
      slug: 'admins', // staff who use the admin panel
      auth: true,
      access: {
        admin: ({ req }) => req.user?.collection === 'admins',
        create: ({ req }) => req.user?.collection === 'admins',
        read: ({ req }) => req.user?.collection === 'admins',
        update: ({ req }) => req.user?.collection === 'admins',
        delete: ({ req }) => req.user?.collection === 'admins',
      },
      fields: [],
    },
    {
      slug: 'users', // people who sign in from the mobile app
      auth: true,
      access: {
        admin: () => false,
        create: ({ req }) => req.user?.collection === 'admins',
        read: ({ req }) => {
          if (req.user?.collection === 'admins') return true
          return req.user ? { id: { equals: req.user.id } } : false
        },
        update: ({ req }) => req.user?.collection === 'admins',
        delete: ({ req }) => req.user?.collection === 'admins',
      },
      fields: [],
    },
  ],
  plugins: [mobileAuth()],
})
```

A project made with `create-payload-app` already has a `users` collection (`src/collections/Users.ts` in the blank template) that is also its `admin.user`. Replace it with the two collections above, or keep it and split it: rename it to `admins` and add a new `users` collection for the app.

Then regenerate the types and the import map:

```sh
npx payload generate:types
npx payload generate:importmap
```

- `generate:types` updates `payload-types.ts`. Until you run it, TypeScript rejects the config above with `This comparison appears to be unintentional because the types '"users" | undefined' and '"admins"' have no overlap`, because the generated types do not know the `admins` collection yet.
- `generate:importmap` lets the admin panel find the plugin's **Revoke** button.

### Create your first users

1. Start the server and open `/admin`. With an empty database it sends you to `/admin/create-first-user`: create the first admin there.
2. Signed in as that admin, create your app users in the **Users** collection. The config above lets only admins create users. To let people create their own accounts, see [Public sign-up](/recipes/sign-up).

Those app users can now sign in with `POST /api/users/mobile/login`.

The plugin adds:

- a `mobile-sessions` collection, one row per signed-in device
- the mobile endpoints on each configured auth collection (`users` by default)
- a `mobile-jwt` auth strategy
- hooks that revoke sessions on password change and remove them on user delete
- your `allowedOrigins` merged into `config.cors`

In the admin panel, select rows in `mobile-sessions` and press **Revoke** to sign those devices out.
