# Production Deployment Guide — Railway + Neon

> Legacy/alternative path. For current fast production deployments, prefer:
>
> - [Hetzner Ubuntu VPS Bootstrap](hetzner-ubuntu-vps-bootstrap.md)
> - [Hetzner Production Deployment](hetzner-production-deployment.md)
> - [Neon To Hetzner Database Migration](neon-to-hetzner-db-migration.md)

This template uses:

- **Railway** for the Medusa API and Admin dashboard.
- **Neon Postgres** as the database source of truth.
- **Netlify** or equivalent static hosting for the Astro storefront.

The low-cost default is one Railway service in `MEDUSA_WORKER_MODE=shared`. Add Redis or split workers only when traffic or background job volume requires it.

---

## Architecture

```text
Neon Postgres
  Pooled DATABASE_URL with sslmode=require

Railway
  medusa-backend
  Dockerfile deployment
  start.sh runs migrations before starting Medusa
  optional Volume mounted at /data for local uploads

Storefront
  Netlify Astro deployment
  PUBLIC_MEDUSA_BACKEND_URL points to Railway public domain
```

---

## Railway Setup

1. Create a Railway project.
2. Add a service from the backend GitHub repository.
3. Use the backend folder as the root directory if the repository contains both `be/` and `fe/`.
4. Use Dockerfile deployment.
5. Set the public HTTP domain.
6. Add production environment variables.
7. Deploy.

The backend startup script must run migrations before serving:

```bash
yarn medusa db:migrate
yarn dev
```

The current `start.sh` already does this.

---

## Required Environment Variables

Set these on the Railway backend service:

```bash
NODE_ENV=production
DATABASE_URL=postgresql://...
DATABASE_SSL=true
MEDUSA_WORKER_MODE=shared
DISABLE_MEDUSA_ADMIN=false
JWT_SECRET=generated-secret
COOKIE_SECRET=generated-secret
JWT_EXPIRES_IN=1d
STORE_CORS=https://store.example.com
ADMIN_CORS=https://api.example.com
AUTH_CORS=https://api.example.com,https://store.example.com
MEDUSA_BACKEND_URL=https://api.example.com
MEDUSA_STOREFRONT_URL=https://store.example.com
RUN_DEMO_SEED=false
FILE_STORAGE_PROVIDER=local
FILE_UPLOAD_DIR=/data/static
```

Do not use localhost values in production.

---

## Railway Volume For Uploads

For low-cost durable uploads, attach a Railway Volume to the Medusa service.

Railway setup:

1. Open the project canvas.
2. Create a `Volume`.
3. Attach it to the Medusa backend service.
4. Mount it at:

```text
/data
```

Backend env:

```bash
FILE_STORAGE_PROVIDER=local
FILE_UPLOAD_DIR=/data/static
```

Uploaded files are served under:

```text
{MEDUSA_BACKEND_URL}/static/...
```

Notes:

- Images uploaded before the volume was attached may need re-uploading.
- Keep one Railway replica when using a single attached volume.
- Use S3-compatible storage later if a project needs stronger portability or disaster recovery.

---

## Optional Integrations

### Stripe

```bash
STRIPE_API_KEY=sk_live_...
STRIPE_WEBHOOK_SECRET=whsec_...
```

After adding Stripe env vars, redeploy and enable Stripe on the target region in Medusa Admin.

### Resend

```bash
RESEND_API_KEY=re_...
RESEND_FROM=Store Name <noreply@example.com>
```

If missing, the local notification provider remains available.

### Meilisearch

```bash
MEILISEARCH_HOST=https://...
MEILISEARCH_API_KEY=...
MEILISEARCH_PUBLIC_HOST=https://...
MEILISEARCH_PRODUCT_INDEX_NAME=products
```

If missing, `/store/products/filtered` falls back to PostgreSQL.

### Redis

```bash
ENABLE_REDIS=true
REDIS_URL=redis://...
```

Use Redis only when the store needs durable queues/cache/event bus or higher traffic. Low-cost first deployments can stay on `ENABLE_REDIS=false`.

### Courier Providers

Manual fulfillment works without courier env vars. Econt and Speedy provider skeletons register only when the enable flag is `true` and credentials exist:

```bash
ENABLE_ECONT=false
ENABLE_SPEEDY=false
```

Courier credentials must never be exposed to the storefront.

---

## First Deploy Checklist

1. Create Neon database.
2. Copy pooled connection string with `sslmode=require`.
3. Create Railway backend service.
4. Set backend env vars.
5. Attach Railway Volume at `/data` if using local uploads.
6. Deploy.
7. Open `/health`.
8. Open `/app`.
9. Create the first admin user from Railway shell:

```bash
npx medusa user -e admin@example.com -p '<secure-password>'
```

10. Create region, countries, sales channel, stock location, fulfillment, shipping options, payment providers.
11. Create publishable API key.
12. Test `GET /store/products` with publishable key.
13. Create a promotion-backed homepage banner and test `/store/homepage-banners`.

---

## Post-Deploy Checks

```bash
curl https://api.example.com/health
```

Expected:

```text
OK
```

Then verify:

- Admin login works at `https://api.example.com/app`.
- Product create/edit works.
- Image upload works and survives redeploy when the Railway Volume is attached.
- Storefront CORS works from the frontend domain.
- `/store/homepage-banners` works with the publishable key.
- Logs show no database connection errors.

---

## Frontend Deployment Notes

Set Netlify frontend env vars:

```bash
PUBLIC_MEDUSA_BACKEND_URL=https://api.example.com
PUBLIC_MEDUSA_PUBLISHABLE_KEY=pk_...
PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_live_...
PUBLIC_DEFAULT_REGION_ID=reg_...
PUBLIC_DEFAULT_COUNTRY_CODE=bg
```

After changing backend routes or banner contracts, redeploy the frontend so static Astro pages rebuild against the new API.

---

## Notes

- Do not commit `.env` files.
- Store secrets in Railway variables.
- Keep Neon and Railway in nearby regions where possible.
- Keep `RUN_DEMO_SEED=false` in production unless demo content is intentionally required.
- Keep `MEDUSA_WORKER_MODE=shared` for the low-cost single-service setup.
