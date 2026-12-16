# Shared rate-limit store

The default rate limiter keeps its counters in memory, per server process. With several instances or serverless functions, pass a `rateLimit.store` backed by Redis or your database so every process counts the same hits.

A rate limit store has one method:

```ts
import type { RateLimitStore } from '@clearlyinnovative/payload-plugin-mobile-auth'

const store: RateLimitStore = {
  // Record one hit; return the count in the current window and when it ends (ms since epoch).
  async hit(key, windowMs) {
    // e.g. Redis INCR + PEXPIRE
    return { count: 1, resetAt: Date.now() + windowMs }
  },
}
```

```ts
mobileAuth({ rateLimit: { store } })
```

Keys are at most 128 characters; longer keys are replaced by a digest before they reach your store.
