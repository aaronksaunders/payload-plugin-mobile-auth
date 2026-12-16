# Local development

The `dev/` folder is a minimal Payload app that uses the plugin from `src/`.

```sh
pnpm install
cp dev/.env.example dev/.env   # set PAYLOAD_SECRET and the SEED_* logins
pnpm seed                      # creates one admin and one app user
pnpm dev                       # http://localhost:3000/admin

pnpm typecheck
pnpm build
pnpm test                      # plugin and client tests on SQLite; no services needed
```

To run the same tests on PostgreSQL or MongoDB, point them at a throwaway server. Each test creates its own `mobile_auth_test_*` database and drops it afterwards.

```sh
# PostgreSQL
docker run -d --rm --name mobile-auth-pg -e POSTGRES_PASSWORD=postgres -p 127.0.0.1:54329:5432 postgres:17
TEST_DB=postgres TEST_POSTGRES_URL=postgres://postgres:postgres@127.0.0.1:54329/postgres pnpm test

# MongoDB, as a one-node replica set
docker run -d --rm --name mobile-auth-mongo -p 127.0.0.1:27019:27017 mongo:8.0 --replSet rs0
docker exec mobile-auth-mongo mongosh --quiet --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"localhost:27017"}]})'
TEST_DB=mongodb TEST_MONGODB_URL='mongodb://127.0.0.1:27019/?replicaSet=rs0&directConnection=true' pnpm test

docker stop mobile-auth-pg mobile-auth-mongo
```

Leave `replicaSet=rs0` out of the URL to test MongoDB without transactions.

See [CONTRIBUTING.md](https://github.com/aaronksaunders/payload-plugin-mobile-auth/blob/main/CONTRIBUTING.md).

## Docs site

This site is built with VitePress from `docs/`:

```sh
pnpm docs:dev       # http://localhost:5173
pnpm docs:build     # docs/.vitepress/dist
```
