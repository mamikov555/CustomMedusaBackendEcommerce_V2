# Homepage Promotion Banners

This backend supports promotion-backed homepage banners for storefront hero and promotional slots.

The banner record intentionally stores only merchandising fields. Promotion title, description, code, discount, dates, campaign ID, and usage state are derived from Medusa Promotions and Campaigns.

## Architecture

```text
Medusa Promotion + Campaign
  -> homepage_banner attachment
  -> GET /store/homepage-banners
  -> Astro homepage hero / promotional slots
```

## Backend Module

The custom module lives at:

```text
src/modules/homepage-banner
```

It registers as:

```ts
resolve: "./src/modules/homepage-banner"
```

Table:

```text
homepage_banner
```

Stored fields:

```text
id
promotion_id
image_url
mobile_image_url
alt
href
position
enabled
created_at
updated_at
deleted_at
```

Do not duplicate campaign fields on the banner. Use the linked promotion as source of truth.

## Migrations

Deployments must run Medusa migrations before serving traffic:

```bash
yarn medusa db:migrate
```

The current `start.sh` runs this automatically before `yarn dev`. Production Docker/hosting setup must preserve that behavior.

If `homepage_banner` does not exist, Admin and Store banner routes will fail with:

```text
relation "homepage_banner" does not exist
```

Fix by running migrations against the same database used by the running service.

## Admin UI

Admin page:

```text
/app/homepage-banners
```

Admin flow:

1. Create a Promotion and Campaign in Medusa Admin.
2. Open Homepage Banners.
3. Search/select an active promotion from the dropdown.
4. Upload desktop and optional mobile images.
5. Optionally set CTA URL, alt text, position, and enabled state.
6. Save.

The UI prevents duplicate banners for the same promotion.

Bulgarian translations for the page live in:

```text
src/admin/i18n/json/bg.json
```

## Admin APIs

Authenticated Admin routes:

```http
GET /admin/homepage-banners
POST /admin/homepage-banners
GET /admin/homepage-banners/:id
PUT /admin/homepage-banners/:id
DELETE /admin/homepage-banners/:id
GET /admin/homepage-banners/promotions
```

`GET /admin/homepage-banners/promotions` powers the promotion selector and returns active promotions with campaign/application data plus `has_banner` and `banner_id`.

Create/update payload:

```json
{
  "promotion_id": "promo_...",
  "image_url": "https://api.example.com/static/desktop.jpg",
  "mobile_image_url": "https://api.example.com/static/mobile.jpg",
  "alt": "Optional alt override",
  "href": "/search?q=lenor",
  "position": 0,
  "enabled": true
}
```

## Storefront API

Public Store route:

```http
GET /store/homepage-banners?limit=20&offset=0
```

Required headers:

```http
x-publishable-api-key: pk_...
Content-Type: application/json
```

Response:

```json
{
  "banners": [
    {
      "id": "01...",
      "promotion_id": "promo_...",
      "campaign_id": "procamp_...",
      "code": "jotis10",
      "title": "Намаление Lenor",
      "description": "test",
      "badge_label": "10 off",
      "image_url": "https://api.example.com/static/desktop.jpg",
      "mobile_image_url": "https://api.example.com/static/mobile.jpg",
      "alt": "Намаление Lenor",
      "href": "/search?q=lenor-discount",
      "position": 0,
      "starts_at": "2026-05-01T09:00:00.000Z",
      "ends_at": "2026-05-05T09:00:00.000Z",
      "application_method": {
        "type": "fixed",
        "target_type": "items",
        "value": 10,
        "currency_code": "eur"
      }
    }
  ],
  "count": 1,
  "limit": 20,
  "offset": 0
}
```

The route only returns banners whose linked promotion is:

- `status = active`
- within campaign start/end dates
- under promotion usage limit
- attached to an enabled banner

## Frontend Integration

The Astro storefront should fetch homepage banners through the shared Medusa client, not directly in components.

Current helper:

```ts
getHomepageBannersSafe(limit)
```

Expected usage:

```ts
const homepageBanners = await getHomepageBannersSafe(5)
```

Homepage hero should use:

- `image_url` as desktop image
- `mobile_image_url` in a `<picture>` source for small screens when present
- `title`, `description`, `badge_label`, and `code` from the response
- `href` as CTA destination
- `alt` for image accessibility

Do not use `/store/promotions/active` for hero images. That endpoint is useful for text-only promotion surfaces such as top bars.

## Railway Production File Storage

For lowest-cost production on Railway, use Medusa local file storage with a Railway Volume.

Railway setup:

1. In the project canvas, create a Volume.
2. Attach it to the Medusa service.
3. Mount it at:

```text
/data
```

Backend env vars:

```bash
FILE_STORAGE_PROVIDER=local
FILE_UPLOAD_DIR=/data/static
MEDUSA_BACKEND_URL=https://api.example.com
```

The backend serves uploaded local files under:

```text
{MEDUSA_BACKEND_URL}/static/...
```

At runtime, `railway-entrypoint.sh` links `.medusa/server/static` to `FILE_UPLOAD_DIR`. This is required because Medusa serves `/static` from `.medusa/server/static`, while the Railway Volume is mounted at `/data`.

Important notes:

- Images uploaded before adding the volume were stored on the old container filesystem and may need re-uploading.
- Railway Volume is a balanced low-cost option: durable across redeploys/restarts, but tied to the Railway service/region.
- For stronger portability and disaster recovery, use S3-compatible storage later.

## Optional S3-Compatible Storage

For AWS S3, Cloudflare R2, DigitalOcean Spaces, or similar:

```bash
FILE_STORAGE_PROVIDER=s3
S3_FILE_URL=https://cdn.example.com/uploads
S3_BUCKET=your-bucket
S3_REGION=auto
S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
S3_PREFIX=uploads/
```

Use this only when the project needs stronger portability, CDN behavior, or disaster recovery.

## Smoke Tests

Store API:

```bash
curl "$PUBLIC_MEDUSA_BACKEND_URL/store/homepage-banners" \
  -H "x-publishable-api-key: $PUBLIC_MEDUSA_PUBLISHABLE_KEY"
```

Admin page:

```text
https://api.example.com/app/homepage-banners
```

Expected:

- Admin can select an existing promotion.
- Admin can upload images.
- Store endpoint returns the banner with promotion-derived fields.
- Storefront homepage renders the uploaded image.
