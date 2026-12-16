# Admin

```ts
import { RevokeSelectedButton } from '@clearlyinnovative/payload-plugin-mobile-auth/admin'
```

The **Revoke** button in the `mobile-sessions` list view. Select rows and press it to sign those devices out (reason `admin`). The plugin registers it on the collection; you do not import it yourself.

Run `npx payload generate:importmap` after installing the plugin so the admin panel can find it.
