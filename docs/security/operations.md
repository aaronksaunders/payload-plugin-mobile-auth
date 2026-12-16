# Operational notes

Things to know when you run the plugin in production.

- **The default rate limiter is per process.** With several instances or serverless, provide `rateLimit.store`. It holds at most 100,000 keys and drops the oldest first, so a flood of requests with different keys can push a counter out before its window ends.
- **Several server processes** share no lock: concurrent refreshes are only serialized within one process. Between processes, the conditional update stops a double rotation and stops a refresh from undoing a revocation.
- **Leave SQLite `transactionOptions` unset** (the default). With it set, a logout that arrives while a refresh is in progress fails with `SQLITE_BUSY`, and later refreshes in the same process can answer `401`.
- **MongoDB with a replica set** can answer `500` when requests for the same session collide ([details](/guide/databases)).
- **Login rate limiting is per email** when no client IP is available (the default on Next.js). That slows down guessing one account's password, but not trying one password against many emails. Set `rateLimit.trustProxy` behind a trusted proxy to limit per IP.
- **Payload's own login is not covered.** `POST /api/users/login` still exists on the collection and this plugin does not rate limit it; only Payload's account lockout (`maxLoginAttempts`) applies there. Limit it at your proxy or firewall.
- **With `checkSessionOnEachRequest: false`** the session row is not read on normal requests. A logout, revoke or password change then only takes effect when the access token expires, and so does deleting the user: on a database that hands out the id of a deleted row again (SQLite does), a deleted user's access token could act as a new user who received the same id, until it expires. Keep the default unless you accept this.
- A client that loses a refresh response and retries after the grace window has to sign in again.
