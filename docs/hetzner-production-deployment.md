# Hetzner Production Deployment

This runbook moves only the Medusa backend stack to one Hetzner VPS. The Astro storefront remains on Netlify and points to the VPS backend URL.

## Architecture

```text
Netlify storefront
  -> https://api.<server-ip>.nip.io
  -> Caddy
  -> Medusa server container
  -> local Postgres / Redis / Meilisearch on the private Docker network

Medusa worker container
  -> Redis queues / workflows
  -> Postgres

Backup container
  -> pg_dump + uploads + Caddy data
  -> Hetzner Storage Box through restic
```

Only Caddy publishes ports `80` and `443`. Postgres, Redis, Meilisearch, and Medusa are private Docker services.

## Server Creation Checklist

1. Create one Hetzner Cloud VPS in a European Hetzner location near the target customers.
2. Use Ubuntu LTS.
3. Add an SSH key and disable password SSH login.
4. Add a Hetzner Cloud Firewall:
   - allow TCP `80` from `0.0.0.0/0` and `::/0`
   - allow TCP `443` from `0.0.0.0/0` and `::/0`
   - allow TCP `22` only from admin IP CIDRs
   - no rules for `5432`, `6379`, `7700`, or `9000`
5. Install Docker and the Docker Compose plugin.
6. Clone the backend repository into `/opt/<client>/backend`.
7. Copy `.env.prod.template` to `.env.prod` and fill in real values.

## Temporary HTTPS Hostname

Before a real domain exists, use:

```text
api.<server-ip>.nip.io
```

Example:

```text
api.138.199.223.178.nip.io
```

Set:

```bash
HETZNER_BACKEND_HOST=api.138.199.223.178.nip.io
MEDUSA_BACKEND_URL=https://api.138.199.223.178.nip.io
ADMIN_CORS=https://api.138.199.223.178.nip.io
AUTH_CORS=https://jotis.netlify.app,https://api.138.199.223.178.nip.io
```

Caddy will request and renew a public TLS certificate as long as ports `80` and `443` reach the server. Do not use bare IP HTTPS for storefront testing because browsers will not trust it.

## Host Firewall

Use Hetzner Cloud Firewall first. Optionally add UFW on the server:

```bash
cd /opt/<client>/backend
SSH_ALLOWED_CIDR=<your-ip>/32 ./ops/hetzner/configure-firewall.sh
```

The app must never expose Postgres, Redis, Meilisearch, or Medusa directly to the public internet.

## First Deploy

```bash
cd /opt/<client>/backend
cp .env.prod.template .env.prod
# edit .env.prod
docker compose --env-file .env.prod -f docker-compose.prod.yml config
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --build
docker compose --env-file .env.prod -f docker-compose.prod.yml logs -f medusa-server
```

If this is a migrated store, stop after confirming `medusa-server` is healthy and run the database migration before connecting the frontend. See [Neon To Hetzner Database Migration](neon-to-hetzner-db-migration.md).

After a database migration from Railway/Neon, also migrate static upload files and rewrite old Railway `/static/...` URLs. See [Static Assets Railway To Hetzner Migration](static-assets-railway-to-hetzner.md).

For fast storefront image loading, product cards and PDP galleries should use cached WebP derivatives instead of raw uploads. See [Image Optimization](image-optimization.md).

If you change `POSTGRES_PASSWORD` after Postgres has already initialized its Docker volume, Medusa will no longer be able to connect. Before production data is restored, reset the local volumes:

```bash
docker compose --env-file .env.prod -f docker-compose.prod.yml down -v
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d postgres
```

Never use `down -v` after production data has been restored unless you intentionally want to delete the local production database.

After the server is healthy, set Netlify:

```bash
PUBLIC_MEDUSA_BACKEND_URL=https://api.<server-ip>.nip.io
PUBLIC_MEDUSA_PUBLISHABLE_KEY=<publishable-key>
PUBLIC_DEFAULT_REGION_ID=<region-id>
```

Run smoke tests:

```bash
BACKEND_URL=https://api.<server-ip>.nip.io \
PUBLISHABLE_API_KEY=<publishable-key> \
./ops/hetzner/smoke-test.sh
```

## Performance Checks

Warm targets:

| Request | Target |
| --- | --- |
| `GET /store/carts/:id` | `<250ms` |
| `POST /store/carts/:id/line-items` | `<500ms` |
| `GET /store/products/filtered` with Meilisearch healthy | `<300ms` |

Request logs emit JSON lines with `event=http_request`, `request_id`, route family, status, and `duration_ms`. Filter requests also emit `filtered_products_timing` so you can separate Meilisearch time from product hydration/pricing.

## Rate Limits

Production defaults are configured through `.env.prod`:

```bash
RATE_LIMIT_AUTH=20/60
RATE_LIMIT_CART_MUTATION=120/60
RATE_LIMIT_STORE_READ=600/60
RATE_LIMIT_ADMIN=300/60
RATE_LIMIT_DEFAULT=300/60
```

The limiter uses Redis through `RATE_LIMIT_REDIS_URL` or `REDIS_URL`. If Redis is unavailable, traffic is not blocked by the limiter; logs and Docker health checks should be checked immediately.

## Backups

Backups use restic to a Hetzner Storage Box.

Required `.env.prod` values:

```bash
RESTIC_REPOSITORY=sftp:uXXXXXX@uXXXXXX.your-storagebox.de:/./medusa-backups/client-name
RESTIC_PASSWORD=<long-random-password>
RESTIC_FORGET_ARGS=--keep-daily 7 --keep-weekly 4 --keep-monthly 3
```

If a Storage Box is not ready during an early migration test, the app stack can still start, but the `backup` service will fail until `RESTIC_REPOSITORY` and SSH access are configured. Do not treat the deployment as production-complete until backups have completed at least once.

The backup container stores:

- Postgres custom-format dump.
- Uploaded files volume.
- Caddy certificate data.
- Redacted `.env.prod` snapshot.

Secrets such as JWT, cookie, Stripe, Resend, Postgres, Meilisearch, and restic passwords are intentionally excluded from the env snapshot. Store the real secrets in a password manager.

## Restore Drill

1. Provision a fresh VPS or stop the current stack.
2. Configure SSH access to the Storage Box.
3. Restore the latest restic snapshot into a temporary directory.
4. Start Postgres only:

```bash
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d postgres
```

5. Restore the dump:

```bash
cat restored/postgres/*.dump | docker compose --env-file .env.prod -f docker-compose.prod.yml exec -T postgres \
  sh -lc 'pg_restore --clean --if-exists --no-owner --username="$POSTGRES_USER" --dbname="$POSTGRES_DB"'
```

6. Restore uploads and Caddy data into their Docker volumes.
7. Start the full stack and run the smoke test.
8. Reindex Meilisearch if needed:

```bash
docker compose --env-file .env.prod -f docker-compose.prod.yml exec medusa-server \
  npx medusa exec ./src/scripts/reindex-meilisearch.js
```

## Rollback

Rollback app code by deploying the previous Git SHA or Docker image tag:

```bash
git checkout <previous-sha>
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --build medusa-server medusa-worker
```

Database restore is never automatic. Only restore Postgres when the data itself is bad and the restore point has been chosen intentionally.

## DDoS Notes

Hetzner provides network-level DDoS protection and Cloud Firewalls. That is the base layer for this stack. For serious application-layer attacks, add Cloudflare/WAF when a real domain exists, then restrict origin access to Cloudflare IP ranges.
