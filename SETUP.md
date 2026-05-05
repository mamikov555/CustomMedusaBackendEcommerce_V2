# New Client Project Setup

How to create a new e-commerce backend from this template.

---

## 1. Create the project

**Option A — GitHub "Use this template" (recommended)**

Click **"Use this template"** on the GitHub repo page. This creates an independent copy with clean Git history.

**Option B — Manual clone**

```bash
git clone https://github.com/Dcayyy/Custom_Medusa_Ecommerce_Backend.git client-name-backend
cd client-name-backend
rm -rf .git
git init
git add .
git commit -m "Initial commit from base template"
```

## 2. Add upstream remote (to pull future base updates)

```bash
git remote add base https://github.com/Dcayyy/Custom_Medusa_Ecommerce_Backend.git
```

To pull improvements from the base template later:

```bash
git fetch base
git merge base/master --allow-unrelated-histories
# Resolve any conflicts, then commit
```

## 3. Configure environment

```bash
cp .env.template .env
npx neonctl@latest init
# or: brew install neonctl && neonctl init
```

Edit `.env` with this client's values:
- `DATABASE_URL` — the Neon pooled connection string with `sslmode=require`
- `STORE_CORS` — the client's storefront URL
- `JWT_SECRET` / `COOKIE_SECRET` — generate random secrets for production
- `RESEND_API_KEY` / `RESEND_FROM` — the client's email provider credentials
- `MEDUSA_BACKEND_URL` — the deployed backend URL
- `MEDUSA_STOREFRONT_URL` — the client's storefront URL

## 4. Start development

```bash
docker compose up --build -d
```

- Backend API: http://localhost:9001
- Admin dashboard: http://localhost:9001/app
- Default admin login: `admin@medusajs.com` / `supersecret`
- Local Docker uses `docker-compose.yml`. Hetzner production uses `docker-compose.prod.yml`, `Dockerfile.hetzner`, Caddy, local Postgres, Redis, Meilisearch, and Storage Box backups.

## 5. Add client-specific customizations

All custom logic goes in `src/`:

```
src/
├── modules/          # Custom modules (ERP sync, fulfillment providers, etc.)
├── subscribers/      # Event handlers (email triggers, webhooks, etc.)
├── workflows/        # Multi-step business logic
├── api/              # Custom API routes
├── admin/            # Admin dashboard customizations (widgets, UI routes)
├── jobs/             # Scheduled background jobs
├── links/            # Module relationship links
└── scripts/          # One-off scripts (seed data, migrations, etc.)
```

Use the `#/` import alias for clean paths:

```ts
import { MyService } from "#modules/my-module/service"
```

## 6. Deploy to Hetzner

Use Hetzner as the preferred production target for fast storefront/cart/search performance:

1. Bootstrap the VPS with [Hetzner Ubuntu VPS Bootstrap](docs/hetzner-ubuntu-vps-bootstrap.md).
2. Deploy the backend with [Hetzner Production Deployment](docs/hetzner-production-deployment.md).
3. If migrating an existing Railway/Neon store, restore data with [Neon To Hetzner Database Migration](docs/neon-to-hetzner-db-migration.md).
4. If Railway hosted uploaded images, migrate files with [Static Assets Railway To Hetzner Migration](docs/static-assets-railway-to-hetzner.md).
5. Update Netlify `PUBLIC_MEDUSA_BACKEND_URL` to the new `https://api.<server-ip>.nip.io` backend URL.

Railway + Neon remains documented as a legacy/alternative path in [Production Deployment Guide — Railway + Neon](docs/production-deployment-guide.md).

---

## What's included in the base template

| Feature | Status |
|---------|--------|
| Full Store API (products, cart, checkout, orders) | Built-in |
| Full Admin API + Dashboard | Built-in |
| Customer auth (register, login) | Built-in |
| Stripe (card) | Optional — set `STRIPE_API_KEY`; see [docs/stripe-setup.md](docs/stripe-setup.md) |
| Cash on delivery | Use system default payment provider in Admin + your ops process |
| Resend email provider | Included (activate via env var) |
| Order confirmation emails | Included |
| Docker development setup | Included with local Redis and local Meilisearch |
| Hetzner production setup | Included with local Postgres, Redis, Meilisearch, Caddy, and backups |
| Production-ready config | Included |
| TypeScript path aliases | Configured |
| pnpm support | Ready (.npmrc configured) |

## Reference docs

- [Configuration Reference](docs/configuration-reference.md) — all env vars and config options
- [Hetzner Ubuntu VPS Bootstrap](docs/hetzner-ubuntu-vps-bootstrap.md) — fresh server setup, Docker, SSH/GitHub auth, firewall
- [Hetzner Production Deployment](docs/hetzner-production-deployment.md) — backend deployment, Caddy/nip.io HTTPS, Netlify env vars
- [Neon To Hetzner Database Migration](docs/neon-to-hetzner-db-migration.md) — migrate existing Railway/Neon stores to local Postgres
- [Static Assets Railway To Hetzner Migration](docs/static-assets-railway-to-hetzner.md) — copy uploaded images/banners and rewrite old static URLs
- [Production Deployment Guide](docs/production-deployment-guide.md) — legacy Railway + Neon setup
- [Third-Party Sync Best Practices](docs/third-party-sync-best-practices.md) — patterns for ERP/API integrations
- [Stripe setup](docs/stripe-setup.md) — keys, webhooks, Admin region providers, storefront checklist
- [Storefront checkout (FE team)](docs/storefront-checkout.md) — Store API, publishable key, Stripe + COD flow
- [Econt integration guide](docs/econt-setup.md) — API notes and how to add a fulfillment provider (planned)
