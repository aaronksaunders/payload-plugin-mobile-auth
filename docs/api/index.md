# API reference

The package has three entry points.

| Import | Runs on | What it gives you |
| --- | --- | --- |
| `@clearlyinnovative/payload-plugin-mobile-auth` | Payload server | [`mobileAuth()`](/api/plugin), `MemoryRateLimitStore`, `decideRefresh`, `redeemRefresh`, `GENERIC_401_BODY`, and the option [types](/api/types) |
| `@clearlyinnovative/payload-plugin-mobile-auth/client` | Your app (any JavaScript runtime) | [`createMobileAuthClient()`](/api/client) and its types |
| `@clearlyinnovative/payload-plugin-mobile-auth/admin` | Payload admin panel | [`RevokeSelectedButton`](/api/admin), found through the import map |

The server adds these [endpoints](/api/endpoints) to each configured auth collection.

`payload` is an optional peer dependency, so a mobile app that imports only `/client` does not download Payload: it gets this package and `jose`.
