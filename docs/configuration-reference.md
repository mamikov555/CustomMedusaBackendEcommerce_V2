# Configuration Reference — MedusaJS

> Quick reference for all configuration options used in this project.
> Sources:
> - [Environment Variables](https://docs.medusajs.com/learn/fundamentals/environment-variables)
> - [Medusa Config](https://docs.medusajs.com/learn/configurations/medusa-config)
> - [Asymmetric Encryption](https://docs.medusajs.com/learn/configurations/medusa-config/asymmetric-encryption)
> - [TS Aliases](https://docs.medusajs.com/learn/configurations/ts-aliases)
> - [pnpm Support](https://docs.medusajs.com/learn/configurations/pnpm)

---

## Table of Contents

1. [Environment Variables by NODE_ENV](#environment-variables-by-node_env)
2. [medusa-config.ts — Full Reference](#medusa-configts--full-reference)
3. [TypeScript Path Aliases](#typescript-path-aliases)
4. [Package Manager: pnpm Support](#package-manager-pnpm-support)
5. [Asymmetric JWT Encryption (Optional)](#asymmetric-jwt-encryption-optional)
6. [Our Project's Current Config Decisions](#our-projects-current-config-decisions)

---

## Environment Variables by NODE_ENV

Medusa loads `.env` files based on `NODE_ENV`:

| NODE_ENV | .env File Loaded |
|----------|-----------------|
| `development` (or not set) | `.env` |
| `production` | Hetzner `.env.prod` or Railway environment variables |
| `staging` | `.env.staging` |
| `test` | `.env.test` |

> **Important:** In production, never commit real secrets. Hetzner uses an untracked `.env.prod` on the VPS; Railway uses service environment variables.

### Predefined Medusa Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `HOST` | Host to run the app on | `localhost` |
| `PORT` | Port to run on | `9000` |
| `DATABASE_URL` | Postgres connection URL. Hetzner Compose builds a local `postgres://...@postgres:5432/...`; Railway/Neon uses a pooled URL with `sslmode=require`. | — |
| `DATABASE_SSL` | Enable SSL database driver options for Neon/Postgres. Use `false` for local Hetzner Postgres. | `true` |
| `ENABLE_REDIS` | Enable Redis-backed modules and `projectConfig.redisUrl` | `false` |
| `REDIS_URL` | Redis connection URL, used only when `ENABLE_REDIS=true` | — |
| `STORE_CORS` | Storefront origins (comma-separated) | `http://localhost:8000` |
| `ADMIN_CORS` | Admin dashboard origins | `http://localhost:7000,...` |
| `AUTH_CORS` | Auth route origins | `http://localhost:7000,...` |
| `JWT_SECRET` | Random string for auth tokens | — (**required** in production) |
| `COOKIE_SECRET` | Random string for cookies | — (**required** in production) |
| `MEDUSA_BACKEND_URL` | URL to deployed Medusa backend | — |
| `LOG_LEVEL` | Allowed log levels | `silly` |
| `LOG_FILE` | File path to save logs | — (none by default) |
| `MEDUSA_DISABLE_TELEMETRY` | Disable analytics | — |

### Template: Stripe, Econt, storefront helpers

| Variable | Description |
|----------|-------------|
| `STRIPE_API_KEY` | Stripe **secret** key; when set, registers `@medusajs/medusa/payment-stripe` (`pp_stripe_stripe`). |
| `STRIPE_WEBHOOK_SECRET` | Signing secret from Stripe webhooks; use in production. Endpoint: `{MEDUSA_BACKEND_URL}/hooks/payment/stripe_stripe`. |
| `ENABLE_ECONT` | Enable the Econt fulfillment provider skeleton when Econt credentials are also set. |
| `ECONT_USERNAME` / `ECONT_PASSWORD` | Server-side Econt credentials. Required with `ENABLE_ECONT=true`. |
| `ECONT_API_URL` | Optional Econt API base URL override. |
| `ECONT_DEMO` | Use Econt demo behavior/configuration (`true` by default). |
| `ENABLE_SPEEDY` | Enable the Speedy fulfillment provider skeleton when Speedy credentials are also set. |
| `SPEEDY_USERNAME` / `SPEEDY_PASSWORD` | Server-side Speedy credentials. Required with `ENABLE_SPEEDY=true`. |
| `SPEEDY_API_URL` | Optional Speedy API base URL override. |
| `SPEEDY_DEMO` | Use Speedy demo behavior/configuration (`true` by default). |
| `FREE_SHIPPING_THRESHOLD_AMOUNT` | Optional minor units for “free shipping over X” (storefront or custom API). |
| `FREE_SHIPPING_THRESHOLD_CURRENCY_CODE` | e.g. `bgn` — pair with amount. |
| `DISPLAY_EUR_TO_BGN_RATE` | Optional display-only rate for dual-currency UI (not Medusa core). |
| `FILE_STORAGE_PROVIDER` | `local` or `s3`. Use `local` for dev and Railway Volume-backed low-cost production; use `s3` for object storage. |
| `FILE_UPLOAD_DIR` | Local file upload directory. Use `/data/static` when a Railway Volume is mounted at `/data`. Defaults to `static`. |
| `S3_FILE_URL` / `S3_BUCKET` / `S3_REGION` / `S3_ENDPOINT` / `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` / `S3_PREFIX` | Optional S3-compatible file storage configuration for production uploads. |

Step-by-step guides: [Stripe setup](stripe-setup.md), [Econt integration](econt-setup.md), [Homepage promotion banners](homepage-banners.md).

### CORS Pattern Examples

```bash
# Allow specific port range locally
STORE_CORS=/http:\/\/localhost:800\d+$/

# Allow any origin on vercel.app
STORE_CORS=/vercel\.app$/

# Allow all HTTP
STORE_CORS=/http:\/\/.+/

# Multiple specific origins
STORE_CORS=http://localhost:4321,https://shop.client.com
```

---

## medusa-config.ts — Full Reference

### projectConfig

| Option | Type | Description |
|--------|------|-------------|
| `databaseUrl` | `string` | Neon pooled PostgreSQL connection URL |
| `databaseName` | `string` | DB name (if not in URL) |
| `databaseDriverOptions` | `object` | PostgreSQL driver options (SSL, pool, etc.) |
| `databaseLogging` | `boolean` | Log DB queries to console (default: `false`) |
| `redisUrl` | `string` | Redis connection URL for sessions |
| `redisOptions` | `object` | Additional ioredis options |
| `redisPrefix` | `string` | Prefix for Redis session keys (default: `sess:`) |
| `workerMode` | `"shared" \| "server" \| "worker"` | Instance mode |
| `sessionOptions` | `object` | express-session options |
| `cookieOptions` | `object` | Cookie settings (sameSite, secure, etc.) |

### projectConfig.http

| Option | Type | Description |
|--------|------|-------------|
| `storeCors` | `string` | Store API CORS origins |
| `adminCors` | `string` | Admin API CORS origins |
| `authCors` | `string` | Auth route CORS origins |
| `jwtSecret` | `string` | JWT signing secret |
| `cookieSecret` | `string` | Cookie signing secret |
| `jwtExpiresIn` | `string` | JWT expiration (default: `"1d"`) |
| `jwtPublicKey` | `string` | Public key for asymmetric JWT |
| `jwtOptions` | `object` | JWT sign options (algorithm, issuer, etc.) |
| `jwtVerifyOptions` | `object` | JWT verify options |
| `compression` | `object` | HTTP compression settings |
| `authMethodsPerActor` | `object` | Auth providers per actor type |
| `restrictedFields` | `object` | Fields blocked from API selection |

### projectConfig.databaseDriverOptions (Neon SSL)

```ts
// Neon / production
databaseDriverOptions: {
  connection: { ssl: { rejectUnauthorized: false } }
}

// Local-only Postgres is not part of the default template.
// Docker dev also uses Neon through DATABASE_URL.
```

Use a Neon pooled connection string with `sslmode=require` and keep `DATABASE_SSL=true`.

### admin

| Option | Type | Description |
|--------|------|-------------|
| `disable` | `boolean` | Disable admin dashboard (default: `false`) |
| `backendUrl` | `string` | URL the admin sends API requests to |
| `storefrontUrl` | `string` | Storefront URL for shareable links |
| `path` | `string` | Admin dashboard path (default: `/app`) |
| `vite` | `function` | Vite config customization |

### modules

Array of module registrations. Each entry:

```ts
{
  resolve: "./src/modules/my-module",  // or NPM package name
  options: { /* module-specific options */ }
}
```

### plugins

Array of plugin registrations (string or object with `resolve` + `options`).

### featureFlags

Object of beta feature toggles:

```ts
featureFlags: {
  index_engine: true,
}
```

---

## TypeScript Path Aliases

Medusa supports the `#` alias prefix for clean imports:

```json
// tsconfig.json
{
  "compilerOptions": {
    "paths": {
      "#/*": ["./src/*"]
    }
  }
}
```

**Usage:**

```ts
// Instead of:
import { MyService } from "../../../modules/my-module/service"

// Use:
import { MyService } from "#modules/my-module/service"
```

---

## Package Manager: pnpm Support

Our project includes an `.npmrc` with required hoist patterns for pnpm compatibility:

```ini
public-hoist-pattern[]=*@medusajs/*
public-hoist-pattern[]=@tanstack/react-query
public-hoist-pattern[]=react-i18next
public-hoist-pattern[]=react-router-dom
```

This ensures Medusa's packages and admin dashboard dependencies are accessible at the top-level `node_modules`.

**To switch from yarn to pnpm:**
1. Delete `yarn.lock`
2. Ensure `.npmrc` has the hoist patterns (already present)
3. Run `pnpm install`

---

## Asymmetric JWT Encryption (Optional)

For enhanced security in production (multi-instance, microservices, JWKS support):

### When to Use

| Scenario | Benefit |
|----------|---------|
| Multi-instance behind load balancer | Centralized signing, reduced risk |
| Microservices architecture | Independent token verification |
| JWKS support | Seamless key rotation |

### Setup Steps

1. Install jsonwebtoken: `yarn add jsonwebtoken`
2. Generate RSA key pair:
   ```bash
   openssl genrsa -out private-key.pem 2048
   openssl rsa -in private-key.pem -pubout -out public-key.pem
   ```
3. Add to `.gitignore`: `*.pem` (already added)
4. Set env vars:
   ```env
   JWT_SECRET_KEY="-----BEGIN RSA PRIVATE KEY-----\n...\n-----END RSA PRIVATE KEY-----"
   JWT_PUBLIC_KEY="-----BEGIN PUBLIC KEY-----\n...\n-----END PUBLIC KEY-----"
   JWT_ALGORITHM=RS256
   JWT_ISSUER=medusa
   ```
5. Update `medusa-config.ts` with `jwtOptions` and `jwtVerifyOptions`

> **Decision:** We are NOT using asymmetric encryption currently. It's documented here for when/if we need it for a client with multi-instance or microservices requirements.

---

## Our Project's Current Config Decisions

| Decision | Value | Reason |
|----------|-------|--------|
| Package manager | Yarn (starter default) | Works out of the box, pnpm-ready via `.npmrc` |
| JWT encryption | Symmetric (shared secret) | Simpler, sufficient for single-tenant Railway deploys |
| Worker mode | `shared` in dev, `server`/`worker` in prod | Separate background tasks from API in production |
| SSL | Enabled for Neon in dev and prod | Neon requires SSL; config infers it from `DATABASE_SSL=true` or `sslmode=require` |
| Path aliases | `#/*` → `./src/*` | Clean imports for custom modules |
| Admin dashboard | Enabled on server, disabled on worker | Save worker resources |
| HTTP compression | Not enabled | The hosting edge/load balancer can handle this |
