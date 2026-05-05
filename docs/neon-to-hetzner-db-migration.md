# Neon To Hetzner Database Migration

Use this when moving an existing Medusa production database from Neon/Railway to the local Postgres service in `docker-compose.prod.yml`.

## Result

The Hetzner stack keeps the existing:

- products, categories, collections, prices, inventory records
- regions, countries, shipping/payment setup
- customers, carts, orders
- publishable API keys
- admin users
- homepage banners and custom module data

After restore, the frontend can usually keep the same `PUBLIC_MEDUSA_PUBLISHABLE_KEY` and `PUBLIC_DEFAULT_REGION_ID` if those records existed in Neon.

## Option A: Dump From Local Machine

Use this if the current Neon `DATABASE_URL` already exists in local `.env`.

```bash
cd /path/to/backend
set -a
. ./.env
set +a
mkdir -p /tmp/jotis-db-migration
docker run --rm \
  -e DATABASE_URL="$DATABASE_URL" \
  -v /tmp/jotis-db-migration:/backup \
  postgres:17-alpine \
  sh -lc 'pg_dump "$DATABASE_URL" --format=custom --no-owner --no-acl --file=/backup/neon-medusa.dump'
ssh root@<server-ip> "mkdir -p /opt/<client>/db-migration"
scp /tmp/jotis-db-migration/neon-medusa.dump root@<server-ip>:/opt/<client>/db-migration/neon-medusa.dump
```

Use a `pg_dump` client version that is equal to or newer than the source database. Neon may run Postgres 17, so this template uses `postgres:17-alpine`.

## Option B: Dump Directly On VPS

Use this if you can paste the Neon production `DATABASE_URL` into the VPS shell.

```bash
mkdir -p /opt/<client>/db-migration
read -s NEON_DATABASE_URL
docker run --rm \
  -e DATABASE_URL="$NEON_DATABASE_URL" \
  -v /opt/<client>/db-migration:/backup \
  postgres:17-alpine \
  sh -lc 'pg_dump "$DATABASE_URL" --format=custom --no-owner --no-acl --file=/backup/neon-medusa.dump'
unset NEON_DATABASE_URL
```

The `read -s` command hides the URL while typing. Paste the full Neon pooled or direct URL, then press Enter.

For Jotis, `<client>` is `jotis`.

## Restore Into Hetzner Postgres

Stop Medusa while restoring:

```bash
cd /opt/<client>/backend
docker compose --env-file .env.prod -f docker-compose.prod.yml stop medusa-server medusa-worker
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d postgres
```

Restore:

```bash
docker compose --env-file .env.prod -f docker-compose.prod.yml exec -T postgres \
  sh -lc 'pg_restore --clean --if-exists --no-owner --username="$POSTGRES_USER" --dbname="$POSTGRES_DB"' \
  < /opt/<client>/db-migration/neon-medusa.dump
```

Do not run `. ./.env.prod` before restore. The production env file contains CORS regexes and backup arguments that are not shell-safe. Let Docker Compose inject env vars into the Postgres container instead.

Start the stack:

```bash
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d
docker compose --env-file .env.prod -f docker-compose.prod.yml exec medusa-server \
  npx medusa exec ./src/scripts/reindex-meilisearch.js
```

If the migrated database contains Railway `/static/...` image URLs, migrate static files next:

- [Static Assets Railway To Hetzner Migration](static-assets-railway-to-hetzner.md)

## Verify

```bash
curl https://api.<server-ip>.nip.io/health
curl https://api.<server-ip>.nip.io/store/products?limit=1 \
  -H "x-publishable-api-key: <existing-publishable-key>"
curl "https://api.<server-ip>.nip.io/store/products/filtered?limit=1&region_id=<existing-region-id>" \
  -H "x-publishable-api-key: <existing-publishable-key>"
```

Then open:

```text
https://api.<server-ip>.nip.io/app
```

## Notes

- Use `pg_dump --format=custom` and `pg_restore`, not plain SQL, for safer clean restores.
- Do not run Medusa writes while restore is happening.
- Keep `docker-compose.prod.yml` on `postgres:17-alpine` when migrating from Neon Postgres 17.
- If `POSTGRES_PASSWORD` changes after the local Postgres volume is created, reset the volume before restore with `docker compose --env-file .env.prod -f docker-compose.prod.yml down -v`. Never do this after production data is restored unless deleting the DB is intentional.
- If `JWT_SECRET` and `COOKIE_SECRET` changed, existing sessions may be invalidated. That is fine; users/admins can log in again.
- If uploads were stored on Railway local volume, database restore keeps image URLs but not the binary files. Move uploads separately if needed.
