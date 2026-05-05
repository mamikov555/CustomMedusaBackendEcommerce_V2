# Disaster Recovery Playbook — Railway + Neon

> Applies to Medusa on Railway with Neon Postgres.

---

## What Is Durable

| Data | Durable Location | Recovery Path |
|------|------------------|---------------|
| Products, orders, customers, regions, settings | Neon Postgres | Neon point-in-time restore or branch |
| Uploaded product/banner files | Railway Volume at `/data` when configured | Restore/re-upload from volume or backup |
| Redis/cache/locks/events | Not enabled in low-cost Railway setup | Add Redis only when needed |
| Meilisearch index | External Meilisearch, if enabled | Reindex from Neon |

---

## Never Do This

| Action | Why |
|--------|-----|
| Delete the Neon project/database | Removes the source of truth |
| Assume the container filesystem is durable | Files outside a Railway Volume/object storage can disappear on deploy/restart |
| Rotate `JWT_SECRET` / `COOKIE_SECRET` without planning | Invalidates sessions and auth tokens |
| Run destructive imports against production without a Neon branch/snapshot | Harder rollback |

---

## Before Risky Changes

1. Create a Neon branch or restore point.
2. Confirm durable upload storage exists if upload data matters.
3. Verify current health:

```bash
curl https://api.example.com/health
```

4. Export critical product/import data if the change affects catalog state.

---

## Restore Database

Preferred path:

1. Open Neon.
2. Restore or branch from the last known-good point.
3. Copy the restored branch's pooled connection string.
4. In Railway, update `DATABASE_URL` for `medusa-backend`.
5. Keep `DATABASE_SSL=true`.
6. Redeploy backend and frontend if API data changed.
7. Verify `/health` and admin login.

---

## Restore Uploaded Files

Low-cost Railway production should use a Railway Volume mounted at `/data` with:

```bash
FILE_STORAGE_PROVIDER=local
FILE_UPLOAD_DIR=/data/static
```

If upload files are missing:

1. Confirm the volume is still attached to the backend service.
2. Confirm `FILE_UPLOAD_DIR=/data/static`.
3. Restart/redeploy the service.
4. Verify image URLs under `/static/...`.
5. Re-upload missing banner/product files if they were created before the volume was attached.

If the volume itself is lost, restore from any external copy available. For stronger file recovery guarantees, move uploads to S3/R2.

---

## Rebuild Search

If Meilisearch is empty or stale:

```bash
npx medusa exec ./src/scripts/reindex-meilisearch.js
```

Run this from the Railway shell for `medusa-backend`, or trigger the admin reindex route if enabled.

---

## Complete Environment Loss

1. Create a new Railway service from the backend repository.
2. Attach or recreate the Railway Volume at `/data` if using local uploads.
3. Point `DATABASE_URL` at the correct Neon branch/database.
4. Set all required Railway env vars from `production-deployment-guide.md`.
5. Deploy.
6. Create an admin user if the database is fresh:

```bash
npx medusa user -e admin@example.com -p '<secure-password>'
```

7. Verify health, admin, uploads, homepage banners, and storefront CORS.
