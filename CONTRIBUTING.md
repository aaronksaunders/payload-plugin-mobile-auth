# Contributing

Issues and pull requests are welcome. For security problems, see [SECURITY.md](./SECURITY.md).

## Setup

```sh
pnpm install
cp dev/.env.example dev/.env   # set PAYLOAD_SECRET and the SEED_* logins
pnpm seed
pnpm dev
```

## Layout

- `src/` the plugin; `src/client/` the mobile client; `src/exports/` public entry points
- `test/` Vitest suites
- `dev/` a Payload app for trying changes

## Before opening a pull request

```sh
pnpm typecheck && pnpm build && pnpm test
```

For changes that touch the database, also run the tests on PostgreSQL and MongoDB (see [Local development](https://aaronksaunders.github.io/payload-plugin-mobile-auth/guide/development)); CI runs all three.

Add a test for behavior you change. After adding or renaming an admin component, run `pnpm generate:importmap`.

## Releasing

Publish with `pnpm publish`, not `npm publish`: pnpm applies `publishConfig.exports`, which points the published package at `dist/`.
