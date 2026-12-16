# Databases

Databases

The test suite passes on each of these, with the official Payload adapters at 3.94.2:

| Database | Adapter | Tested with | Database transactions |
| --- | --- | --- | --- |
| SQLite | `@payloadcms/db-sqlite` | Local file | None by default |
| PostgreSQL | `@payloadcms/db-postgres` | PostgreSQL 14 and 17 | Yes |
| MongoDB, replica set | `@payloadcms/db-mongodb` | MongoDB 8.0 | Yes |
| MongoDB, standalone | `@payloadcms/db-mongodb` | MongoDB 8.0 | None |

The plugin needs no database-specific setup, and does not require transactions: refresh tokens are rotated with a single conditional update.

**MongoDB:** Payload uses transactions only when the connection string contains `replicaSet=`. With them, two requests that write the same session at the same moment can collide, and MongoDB aborts one with a write conflict, which returns `500`:

- A refresh that loses can simply be retried (the included client does).
- A logout, session revoke or password change that loses changes nothing and has to be repeated. The included client's `logout()` signs out locally whatever the server answers, so in that case the session stays valid on the server until it expires or is revoked.
