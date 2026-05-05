# Frontend Handoff

Use this as the first backend-local document for any frontend developer integrating a storefront with this Medusa backend template.

## Read This First

1. `docs/storefront-api-reference.md` — complete Store API and custom route contract.
2. `docs/storefront-checkout.md` — checkout, Stripe, manual/COD, shipping, and delivery helper flow.
3. `docs/homepage-banners.md` — promotion-backed homepage banner setup, Admin flow, FE contract, and production file storage.
4. `docs/configuration-reference.md` — backend env vars and integration flags.
5. `docs/econt-setup.md` — courier skeleton status and future Econt/Speedy implementation path.
6. `../docs/ecommerce-template/03-store-api-contract.md` — cross-template FE view-model contract.
7. `../docs/ecommerce-template/04-frontend-astro-template.md` — clean Astro template architecture.
8. `../docs/ecommerce-template/08-qa-acceptance-checklist.md` — launch QA checklist.

## Canonical Frontend Env Vars

Use these names in the reusable Astro template unless a client framework requires different public prefixes:

```bash
PUBLIC_MEDUSA_BACKEND_URL=https://api.example.com
PUBLIC_MEDUSA_PUBLISHABLE_KEY=pk_...
PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_live_...
PUBLIC_DEFAULT_REGION_ID=reg_...
PUBLIC_DEFAULT_COUNTRY_CODE=bg
```

Never expose backend secrets in the frontend:

- `STRIPE_API_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `RESEND_API_KEY`
- `ECONT_USERNAME`
- `ECONT_PASSWORD`
- `SPEEDY_USERNAME`
- `SPEEDY_PASSWORD`
- `DATABASE_URL`
- Medusa admin credentials

## Required Store API Headers

Every `/store/*` request must include:

```http
x-publishable-api-key: <PUBLIC_MEDUSA_PUBLISHABLE_KEY>
Content-Type: application/json
```

Authenticated customer requests also include:

```http
Authorization: Bearer <customer_jwt>
```

## Integration Rules

- Use Medusa core Store API for cart, checkout, payment sessions, shipping options, orders, regions, categories, products, and promotions on carts.
- Use backend custom routes only where the template intentionally exposes frontend-friendly shapes: filtered products, batch prices, search suggestions, delivery helpers, tracking, wishlist, and merchandising promotions.
- Do not call courier APIs, Stripe secret APIs, Resend, or database endpoints from the browser.
- Treat `filters` from `/store/products/filtered` as the preferred PLP filter model. `facets` remains for compatibility and debugging.
- Treat `/store/homepage-banners` as the homepage hero/banner source. It combines uploaded banner images with Medusa promotion/campaign data. Do not use `/store/promotions/active` for image-backed hero banners.
- Treat Medusa shipping options as the checkout source of truth. Delivery helper routes are UX-only.
- Treat Econt/Speedy as provider skeletons until a project supplies real courier credentials, demo/prod API details, COD rules, and label/tracking requirements.
- Build UI from mapped view models, not raw Medusa response objects.

## BE-Only Frontend Catalog Requirements

The storefront no longer invents mock card data, stock state, images, or variant IDs. Listing surfaces use `/store/products/filtered`, so each returned product should include enough data for truthful cards and direct add-to-cart:

```json
{
  "id": "prod_...",
  "title": "Product title",
  "handle": "product-handle",
  "images": [{ "url": "https://..." }],
  "price": {
    "calculated_amount": 1234,
    "original_amount": 1499,
    "currency_code": "eur"
  },
  "variant_id": "variant_...",
  "in_stock": true
}
```

Current FE behavior if those fields are absent:

- Missing `variant_id` / `variants[0].id` disables add-to-cart on homepage, PLP, search, and related product cards.
- Missing `in_stock` / `inventory_quantity` is treated as not in stock; the FE will not assume availability.
- Missing image URLs render a neutral missing-image state; the FE will not substitute placeholder product imagery.

## Useful Smoke Tests

```bash
curl "$PUBLIC_MEDUSA_BACKEND_URL/store/products" \
  -H "x-publishable-api-key: $PUBLIC_MEDUSA_PUBLISHABLE_KEY"

curl "$PUBLIC_MEDUSA_BACKEND_URL/store/products/filtered?limit=1" \
  -H "x-publishable-api-key: $PUBLIC_MEDUSA_PUBLISHABLE_KEY"

curl "$PUBLIC_MEDUSA_BACKEND_URL/store/search/suggestions?q=test" \
  -H "x-publishable-api-key: $PUBLIC_MEDUSA_PUBLISHABLE_KEY"

curl "$PUBLIC_MEDUSA_BACKEND_URL/store/homepage-banners" \
  -H "x-publishable-api-key: $PUBLIC_MEDUSA_PUBLISHABLE_KEY"
```

Checkout smoke tests should follow `docs/storefront-checkout.md`.

