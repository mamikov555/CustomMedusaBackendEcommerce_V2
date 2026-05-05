# Storefront API Reference

Complete reference for integrating a frontend with this Medusa v2 backend.
Covers every endpoint the storefront needs — Medusa core APIs and custom endpoints.

---

## Table of Contents

- [Setup & Authentication](#setup--authentication)
- [Required Headers](#required-headers)
- [Error Handling](#error-handling)
- [Customer Auth](#customer-auth)
- [Email Verification](#email-verification)
- [Customer Profile & Addresses](#customer-profile--addresses)
- [Products](#products)
- [Product Filtering & Search](#product-filtering--search)
- [Batch Pricing](#batch-pricing)
- [Search Config (Meilisearch)](#search-config-meilisearch)
- [Wishlist / Favorites](#wishlist--favorites)
- [Cart](#cart)
- [Promotions](#promotions)
- [Homepage Banners](#homepage-banners)
- [Checkout](#checkout)
- [Delivery Helpers](#delivery-helpers)
- [Orders](#orders)
- [Regions & Currencies](#regions--currencies)
- [Product Categories & Collections](#product-categories--collections)
- [TypeScript Types](#typescript-types)

---

## Setup & Authentication

### Base URL

```
Production:  https://api.yourstore.com   (MEDUSA_BACKEND_URL)
Development: http://localhost:9000
```

### Publishable API Key

Every `/store/*` request **must** include the publishable API key. Without it,
Medusa returns `401` with:

```json
{ "type": "not_allowed", "message": "Publishable API key required..." }
```

Get the key from the admin dashboard: **Settings → API Keys → Publishable**.

### Customer Auth Flow

```
1. Register:  POST /auth/customer/emailpass/register  →  { token }
2. Create:    POST /store/customers  (with token)     →  { customer }
   ↳ Backend sends verification email automatically
3. Verify:    Customer clicks email link → FE calls POST /store/customers/verify-email
4. Login:     POST /auth/customer/emailpass            →  { token }
5. Use token: Authorization: Bearer <token>  on all authenticated requests
```

The register step creates an **auth identity** but not a customer record.
You must call `POST /store/customers` once after registration to create the
actual customer profile. The backend automatically sends a verification email
upon customer creation. **Unverified accounts cannot use the wishlist.**
Subsequent logins return a token with the full `actor_id` set.

---

## Required Headers

### All Store Requests

```http
x-publishable-api-key: pk_xxxxxxxxxxxx
Content-Type: application/json
```

### Authenticated Requests (wishlist, profile, orders)

```http
x-publishable-api-key: pk_xxxxxxxxxxxx
Content-Type: application/json
Authorization: Bearer <jwt_token>
```

---

## Error Handling

All endpoints follow consistent error patterns. Build your FE error handling
around these HTTP status codes:

| Status | Meaning | When It Happens | FE Action |
|--------|---------|-----------------|-----------|
| `200` | Success | Normal response | Parse response body |
| `201` | Created | New resource created (wishlist add, customer create) | Parse response body |
| `400` | Bad Request | Missing/invalid fields in request body | Show validation error |
| `401` | Unauthorized | Missing or expired token, missing API key | Redirect to login |
| `404` | Not Found | Resource doesn't exist | Show "not found" UI |
| `409` | Conflict | Duplicate resource (e.g. email already registered) | Show specific error |
| `422` | Unprocessable | Validation passed but business logic failed | Show specific error |
| `500` | Server Error | Unexpected backend error | Show generic error |
| `503` | Unavailable | Service down (e.g. search unavailable) | Use fallback / retry |

### Error Response Shape

```typescript
// Medusa core errors
{ type: string; message: string }

// Custom endpoint errors
{ message: string; error?: string }
```

### Recommended FE Error Handler

```typescript
async function medusaFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "x-publishable-api-key": PUBLISHABLE_KEY,
    ...(options.headers as Record<string, string>),
  }

  const token = getStoredToken()
  if (token) {
    headers["Authorization"] = `Bearer ${token}`
  }

  const res = await fetch(`${BASE_URL}${path}`, { ...options, headers })

  if (res.status === 401) {
    clearStoredToken()
    // Redirect to login or show login modal
    throw new AuthError("Session expired")
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new ApiError(res.status, body.message || "Request failed")
  }

  return res.json()
}
```

---

## Customer Auth

### Register

```
POST /auth/customer/emailpass/register
```

**Headers**: `Content-Type: application/json` (no auth needed)

**Body**:
```json
{
  "email": "customer@example.com",
  "password": "SecurePass123!"
}
```

**Response** `200`:
```json
{
  "token": "eyJhbG..."
}
```

**Errors**:
- `400` — invalid email or password too weak
- `409` — email already registered

**Important**: This token has an empty `actor_id`. You **must** call
`POST /store/customers` next to create the customer record. After the customer
is created, a **verification email** is sent automatically — see
[Email Verification](#email-verification).

---

### Create Customer Profile (after register)

```
POST /store/customers
```

**Headers**: Bearer token from register + publishable key

**Body**:
```json
{
  "first_name": "John",
  "last_name": "Doe",
  "email": "customer@example.com",
  "phone": "+359888123456"
}
```

**Response** `200`:
```json
{
  "customer": {
    "id": "cus_01ABC...",
    "email": "customer@example.com",
    "first_name": "John",
    "last_name": "Doe",
    "phone": "+359888123456",
    "has_account": true,
    "addresses": [],
    "created_at": "2026-03-28T10:00:00.000Z",
    "updated_at": "2026-03-28T10:00:00.000Z"
  }
}
```

---

### Login

```
POST /auth/customer/emailpass
```

**Body**:
```json
{
  "email": "customer@example.com",
  "password": "SecurePass123!"
}
```

**Response** `200`:
```json
{
  "token": "eyJhbG..."
}
```

**Errors**:
- `401` — invalid email or password

**Note**: Store the JWT token securely (httpOnly cookie preferred, or localStorage
as fallback). The token expires based on `JWT_EXPIRES_IN` (default: 1 day).

---

### Logout

```
DELETE /auth/session
```

**Headers**: Bearer token

**Response** `200`: Empty body.

FE should clear the stored token regardless of the response.

---

## Email Verification

When a customer account is created, the backend **automatically** sends a
verification email to the customer's address. The email contains a link to
`{STOREFRONT_URL}/verify-email?token=xxx&email=yyy`.

The FE must build a `/verify-email` page that reads the query params and calls
the verification endpoint.

**Verification status** is stored in `customer.metadata.email_verified` (boolean).
Check it on `GET /store/customers/me` to show a verification banner.

**Unverified accounts are blocked** from using the Wishlist API (returns `403`
with `code: "EMAIL_NOT_VERIFIED"`). Cart, checkout, and browsing work normally.

### Verify Email

```
POST /store/customers/verify-email
```

**Headers**: `Content-Type: application/json` (no auth needed — this is a public endpoint)

**Body**:
```json
{
  "token": "a1b2c3d4e5f6...",
  "email": "customer@example.com"
}
```

**Response** `200`:
```json
{
  "message": "Email verified successfully",
  "verified": true
}
```

**Errors**:
- `400` — missing fields or invalid/expired token
- `404` — no customer found with that email

**Already verified** — returns `200` with `{ "message": "Email already verified", "verified": true }`.

**Expired token** — returns `400` with `{ "message": "Verification link has expired...", "expired": true }`.
The FE should prompt the user to resend.

After successful verification, the backend also sends the welcome email.

---

### Resend Verification Email

```
POST /store/customers/me/resend-verification
```

**Headers**: Bearer token + publishable key (auth required)

**Body**: None

**Response** `200`:
```json
{
  "message": "Verification email sent"
}
```

**Errors**:
- `429` — rate limited (wait 60 seconds between requests)
- `500` — email delivery failed

**Already verified** — returns `200` with `{ "message": "Email already verified", "verified": true }`.

---

### Checking Verification Status

After login, call `GET /store/customers/me` and inspect `metadata`:

```json
{
  "customer": {
    "id": "cus_01ABC...",
    "email": "customer@example.com",
    "metadata": {
      "email_verified": true,
      "email_verified_at": "2026-03-29T08:15:00.000Z"
    }
  }
}
```

If `metadata` is `null` or `metadata.email_verified` is `false`, show a
banner prompting the customer to check their inbox or resend.

---

### FE Integration Pattern

```typescript
// After registration (POST /store/customers succeeds):
// Show "Check your inbox" screen. No extra API call needed.

// /verify-email page:
async function verifyEmail(token: string, email: string) {
  const res = await fetch(`${API_URL}/store/customers/verify-email`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token, email }),
  })
  const data = await res.json()
  if (!res.ok) {
    if (data.expired) {
      // Show "link expired" + resend button
    } else {
      // Show generic error
    }
    return
  }
  // Success → redirect to login or dashboard
}

// Check verification on app load:
function isEmailVerified(customer: Customer): boolean {
  return customer.metadata?.email_verified === true
}

// Resend button handler:
async function resendVerification(token: string) {
  const res = await fetch(`${API_URL}/store/customers/me/resend-verification`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${token}`,
      "x-publishable-api-key": PK,
      "Content-Type": "application/json",
    },
  })
  if (res.status === 429) {
    // Show "please wait" message
  }
}
```

---

## Customer Profile & Addresses

### Get Profile

```
GET /store/customers/me
```

**Auth**: Required

**Response** `200`:
```json
{
  "customer": {
    "id": "cus_01ABC...",
    "email": "customer@example.com",
    "first_name": "John",
    "last_name": "Doe",
    "phone": "+359888123456",
    "has_account": true,
    "addresses": [
      {
        "id": "addr_01ABC...",
        "first_name": "John",
        "last_name": "Doe",
        "address_1": "ul. Vitosha 1",
        "city": "Sofia",
        "postal_code": "1000",
        "country_code": "bg",
        "phone": "+359888123456",
        "is_default_shipping": true
      }
    ]
  }
}
```

---

### Update Profile

```
POST /store/customers/me
```

**Auth**: Required

**Body** (all fields optional):
```json
{
  "first_name": "John",
  "last_name": "Doe",
  "phone": "+359888654321"
}
```

---

### Add Address

```
POST /store/customers/me/addresses
```

**Auth**: Required

**Body**:
```json
{
  "first_name": "John",
  "last_name": "Doe",
  "address_1": "ul. Vitosha 1",
  "address_2": "apt. 5",
  "city": "Sofia",
  "postal_code": "1000",
  "country_code": "bg",
  "phone": "+359888123456",
  "is_default_shipping": true
}
```

---

### Update Address

```
POST /store/customers/me/addresses/:address_id
```

---

### Delete Address

```
DELETE /store/customers/me/addresses/:address_id
```

---

## Products

### List Products (Medusa Core)

```
GET /store/products
```

**Auth**: Not required

**Query Parameters**:

| Param | Type | Example | Description |
|-------|------|---------|-------------|
| `limit` | number | `20` | Page size (default 20, max 100) |
| `offset` | number | `0` | Pagination offset |
| `q` | string | `"shirt"` | Text search |
| `category_id` | string[] | `cat_01ABC` | Filter by category ID |
| `collection_id` | string[] | `col_01ABC` | Filter by collection ID |
| `fields` | string | `+variants.calculated_price` | Additional fields to include |
| `region_id` | string | `reg_01ABC` | For calculated pricing |
| `currency_code` | string | `eur` | For calculated pricing |

**Response** `200`:
```json
{
  "products": [
    {
      "id": "prod_01ABC...",
      "title": "Classic White Shirt",
      "handle": "classic-white-shirt",
      "description": "...",
      "thumbnail": "https://...",
      "status": "published",
      "images": [{ "url": "https://...", "id": "img_01..." }],
      "options": [{ "id": "opt_01...", "title": "Size", "values": [...] }],
      "variants": [{ "id": "var_01...", "title": "M", "sku": "SHIRT-M", ... }],
      "categories": [{ "id": "cat_01...", "name": "Shirts", "handle": "shirts" }]
    }
  ],
  "count": 42,
  "offset": 0,
  "limit": 20
}
```

---

### Get Single Product

```
GET /store/products/:handle
```

or by ID:

```
GET /store/products/:id
```

Pass `?fields=+variants.calculated_price&region_id=reg_01ABC` for pricing.

---

## Product Filtering & Search

### Filtered Products (Custom Endpoint)

```
GET /store/products/filtered
```

**Auth**: Not required

Rich filtering with faceted counts. Uses Meilisearch when available,
falls back to PostgreSQL automatically. The FE doesn't need to know
which engine is being used — the response shape is identical.

**Query Parameters**:

| Param | Type | Example | Description |
|-------|------|---------|-------------|
| `category_handle` | string / string[] | `fruits` | Filter by category handle(s) |
| `collection_handle` | string / string[] | `fresh-products` | Filter by collection handle(s) |
| `category` | string / string[] | `fruits` | Filter by category handle/value |
| `collection` | string / string[] | `fresh-products` | Filter by collection handle/value |
| `tag` | string / string[] | `organic` | Filter by product tags |
| `product_type` | string / string[] | `grocery` | Filter by product type |
| `material` | string / string[] | `cotton` | Filter by Medusa product material |
| `discountable` | boolean | `true` | Filter by Medusa discountable flag |
| `unit` | string / string[] | `kg` | Filter by variant option value |
| `color` | string / string[] | `white` | Filter by color option |
| `size` | string / string[] | `M` | Filter by size option |
| `variant_title` | string / string[] | `1kg` | Filter by variant title |
| `q` | string | `"evening"` | Full-text search |
| `sort` | string | `newest` | Sort: `newest`, `price_asc`, `price_desc`, `bestselling` |
| `limit` | number | `24` | Page size (default 24, max 100) |
| `offset` | number | `0` | Pagination offset |
| `region_id` | string | `reg_01ABC` | For calculated pricing |

**Multi-value filters**: Pass array params as `?color=white&color=black` or
`?color[]=white&color[]=black`.

**Response** `200`:
```json
{
  "products": [
    {
      "id": "prod_01ABC...",
      "title": "Classic White Shirt",
      "handle": "classic-white-shirt",
      "subtitle": null,
      "material": "100% Cotton",
      "created_at": "2026-03-15T10:00:00.000Z",
      "categories": [{ "name": "Shirts", "handle": "shirts" }],
      "images": [{ "url": "https://...", "rank": 0 }],
      "options": [{ "title": "Size", "values": ["S", "M", "L", "XL"] }],
      "price": {
        "calculated_amount": 9500,
        "original_amount": 9500,
        "currency_code": "eur"
      }
    }
  ],
  "count": 15,
  "limit": 24,
  "offset": 0,
  "facets": {
    "categories": [
      { "handle": "shirts", "name": "Shirts", "count": 10 }
    ]
  },
  "filters": [
    {
      "key": "unit",
      "label": "Unit",
      "type": "checkbox",
      "multi": true,
      "options": [{ "value": "kg", "label": "kg", "count": 8 }]
    }
  ]
}
```

**Facet counts are disjunctive**: When filtering by one value, counts for that
same filter group show how many products match each option *without* that group
applied. This lets users see all available sibling options even when one is
selected.

**Prices are in minor units** (cents): `9500` = `95.00 EUR`. Divide by 100
for display.

**Errors**:
- `500` — server error (both Meilisearch and PostgreSQL fallback failed)

---

## Batch Pricing

### Get Prices for Multiple Products

```
POST /store/products/prices
```

**Auth**: Not required

Fetches the lowest variant price per product. Useful after getting product IDs
from client-side Meilisearch search results.

**Body**:
```json
{
  "ids": ["prod_01ABC...", "prod_01DEF..."],
  "region_id": "reg_01ABC",
  "currency_code": "eur"
}
```

Provide either `region_id` (recommended) or `currency_code`. If `region_id`
is provided, the currency is resolved from the region automatically.

Maximum 100 IDs per request.

**Response** `200`:
```json
{
  "prices": {
    "prod_01ABC...": {
      "calculated_amount": 9500,
      "original_amount": 12000,
      "currency_code": "eur"
    },
    "prod_01DEF...": {
      "calculated_amount": 14900,
      "original_amount": 14900,
      "currency_code": "eur"
    }
  }
}
```

`original_amount` differs from `calculated_amount` when a sale/promotion is active.

If no currency can be resolved, all prices will be `null`.

---

## Search Config (Meilisearch)

### Get Client-Side Search Config

```
GET /store/search/config
```

**Auth**: Not required

Returns the Meilisearch connection details for direct client-side search.
The API key is a **search-only key** — safe to expose in the browser.

**Response** `200`:
```json
{
  "host": "https://search.yourstore.com",
  "apiKey": "abc123...",
  "indexName": "products"
}
```

**Response** `503`:
```json
{ "message": "Search is not available" }
```

Use this only if a frontend intentionally performs direct Meilisearch queries:

```typescript
import { MeiliSearch } from "meilisearch"

const config = await medusaFetch("/store/search/config")
const client = new MeiliSearch({ host: config.host, apiKey: config.apiKey })
const index = client.index(config.indexName)

// Direct instant search
const results = await index.search("white shirt", {
  filter: ["category_handles = shirts"],
  facets: ["category_handles", "colors", "sizes"],
  limit: 24,
})
```

For autocomplete, prefer the backend suggestions endpoint below so the FE does not have to duplicate fallback logic.

### Search Suggestions

```http
GET /store/search/suggestions?q=banani&limit=8&taxonomy_limit=6
```

**Auth**: Not required

Uses Meilisearch when configured and healthy. Falls back to Medusa query data when Meilisearch is disabled or unavailable.

**Response** `200`:
```json
{
  "query": "banani",
  "products": [
    {
      "id": "prod_01ABC...",
      "title": "Banani",
      "handle": "banani",
      "thumbnail": "https://...",
      "href": "/products/banani"
    }
  ],
  "categories": [
    {
      "label": "Fruits",
      "handle": "fruits",
      "href": "/categories/fruits",
      "count": 4
    }
  ],
  "collections": [
    {
      "label": "Fresh Products",
      "handle": "fresh-products",
      "href": "/collections/fresh-products",
      "count": 2
    }
  ],
  "source": "meilisearch"
}
```

---

## Wishlist / Favorites

All wishlist endpoints require **customer authentication** AND a **verified email**.
Unauthenticated requests return `401 Unauthorized`. Unverified accounts return
`403` with `{ "code": "EMAIL_NOT_VERIFIED" }` — the FE should prompt the user
to verify their email before using favorites.

### List Wishlist

```
GET /store/wishlist
```

**Auth**: Required

**Query Parameters**:

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `limit` | number | `50` | Page size (max 100) |
| `offset` | number | `0` | Pagination offset |

**Response** `200`:
```json
{
  "wishlist_items": [
    {
      "id": "01KMTZ...",
      "product_id": "prod_01ABC...",
      "created_at": "2026-03-28T10:00:00.000Z",
      "product": {
        "id": "prod_01ABC...",
        "title": "Classic White Shirt",
        "handle": "classic-white-shirt",
        "thumbnail": "https://...",
        "status": "published",
        "images": [{ "url": "https://..." }]
      }
    }
  ],
  "count": 3,
  "offset": 0,
  "limit": 50
}
```

Products that have been unpublished or deleted are automatically filtered out
of the response (the wishlist item still exists in the DB but won't appear).

---

### Add to Wishlist

```
POST /store/wishlist
```

**Auth**: Required

**Body**:
```json
{
  "product_id": "prod_01ABC..."
}
```

**Response** `201` (newly added):
```json
{
  "wishlist_item": {
    "id": "01KMTZ...",
    "customer_id": "cus_01ABC...",
    "product_id": "prod_01ABC...",
    "created_at": "2026-03-28T10:00:00.000Z",
    "updated_at": "2026-03-28T10:00:00.000Z",
    "deleted_at": null
  }
}
```

**Response** `200` (already in wishlist — idempotent):

Same shape, returns the existing item. No error, no duplicate.

**Errors**:
- `400` — `product_id` missing or not a string
- `401` — not authenticated
- `404` — product doesn't exist or is not published

**Idempotency**: Calling this multiple times with the same `product_id` is
safe. The first call creates the item (`201`), subsequent calls return the
existing item (`200`). This is true even under concurrent requests — race
conditions are handled at the database level.

---

### Remove from Wishlist

```
DELETE /store/wishlist/:product_id
```

**Auth**: Required

The `:product_id` parameter is the **product ID** (not the wishlist item ID).
This makes the FE integration simple — you always work with product IDs.

**Response** `200`:
```json
{
  "product_id": "prod_01ABC...",
  "object": "wishlist_item",
  "deleted": true
}
```

**Errors**:
- `401` — not authenticated
- `404` — product is not in the customer's wishlist

---

### FE Integration Pattern for Wishlist

```typescript
// Store wishlist product IDs in memory for quick heart icon rendering
let wishlistIds = new Set<string>()

async function loadWishlist() {
  const data = await medusaFetch<WishlistResponse>("/store/wishlist")
  wishlistIds = new Set(data.wishlist_items.map(item => item.product_id))
  return data
}

function isInWishlist(productId: string): boolean {
  return wishlistIds.has(productId)
}

async function toggleWishlist(productId: string) {
  if (isInWishlist(productId)) {
    await medusaFetch(`/store/wishlist/${productId}`, { method: "DELETE" })
    wishlistIds.delete(productId)
  } else {
    await medusaFetch("/store/wishlist", {
      method: "POST",
      body: JSON.stringify({ product_id: productId }),
    })
    wishlistIds.add(productId)
  }
}
```

---

## Promotions

### Active Promotions For Merchandising

```http
GET /store/promotions/active?limit=20&offset=0
```

**Auth**: Not required

Use this route for text-only promo rails, offer badges, top bars, and "current offers" sections. It returns public display data only. Cart discount application still uses Medusa core cart promotion endpoints.

Do not use this route for image-backed homepage hero banners. Use [`/store/homepage-banners`](#homepage-banners), which combines uploaded banner images with promotion/campaign data.

Optional query params:

| Param | Type | Description |
|-------|------|-------------|
| `limit` | number | Page size, default `20`, max `100` |
| `offset` | number | Pagination offset |
| `automatic_only` | boolean | Return only automatic promotions when `true` |

**Response** `200`:
```json
{
  "promotions": [
    {
      "id": "promo_01ABC...",
      "code": "SUMMER20",
      "title": "Summer Sale",
      "description": "Save on selected products.",
      "badge_label": "20% off",
      "type": "standard",
      "is_automatic": false,
      "starts_at": "2026-06-01T00:00:00.000Z",
      "ends_at": "2026-06-30T23:59:59.000Z",
      "application_method": {
        "type": "percentage",
        "target_type": "items",
        "value": 20,
        "currency_code": null
      }
    }
  ],
  "count": 1,
  "limit": 20,
  "offset": 0
}
```

---

## Homepage Banners

### Promotion-Backed Homepage Banners

```http
GET /store/homepage-banners?limit=20&offset=0
```

**Auth**: Not required, but publishable API key is required.

Use this route for homepage hero carousels and image-backed promotional slots. Banners are managed in Admin under `/app/homepage-banners` and must be linked to an existing active Medusa promotion. The route returns uploaded banner images plus derived promotion/campaign fields.

Optional query params:

| Param | Type | Description |
|-------|------|-------------|
| `limit` | number | Page size, default `20`, max `100` |
| `offset` | number | Pagination offset |

**Response** `200`:
```json
{
  "banners": [
    {
      "id": "01KQP794EYEAWVN58F78H4QDA5",
      "promotion_id": "promo_01ABC...",
      "campaign_id": "procamp_01ABC...",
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

Visibility rules:

- Linked promotion must be `active`.
- Linked promotion must have usage remaining.
- Linked campaign must be within start/end dates.
- Banner must be `enabled`.

Frontend rendering guidance:

- Use `image_url` as desktop image.
- Use `mobile_image_url` with a `<picture>` media source when present.
- Use `alt` for image accessibility.
- Use `href` for CTA destination.
- Use `title`, `description`, `badge_label`, and `code` directly from this response.

More setup details: [`homepage-banners.md`](homepage-banners.md).

---

## Cart

All cart operations use Medusa core endpoints. Cart ID should be stored in
localStorage or a cookie for guest users, and associated with the customer
on login.

### Create Cart

```
POST /store/carts
```

**Auth**: Optional (guest carts are supported)

**Body**:
```json
{
  "region_id": "reg_01ABC...",
  "sales_channel_id": "sc_01ABC..."
}
```

**Response** `200`:
```json
{
  "cart": {
    "id": "cart_01ABC...",
    "region_id": "reg_01ABC...",
    "items": [],
    "total": 0,
    "subtotal": 0,
    "shipping_total": 0,
    "tax_total": 0
  }
}
```

---

### Add Line Item

```
POST /store/carts/:cart_id/line-items
```

**Body**:
```json
{
  "variant_id": "var_01ABC...",
  "quantity": 1
}
```

---

### Update Line Item

```
POST /store/carts/:cart_id/line-items/:item_id
```

**Body**:
```json
{
  "quantity": 2
}
```

---

### Remove Line Item

```
DELETE /store/carts/:cart_id/line-items/:item_id
```

---

### Get Cart

```
GET /store/carts/:cart_id
```

---

### Add Shipping Address

```
POST /store/carts/:cart_id
```

**Body**:
```json
{
  "shipping_address": {
    "first_name": "John",
    "last_name": "Doe",
    "address_1": "ul. Vitosha 1",
    "city": "Sofia",
    "postal_code": "1000",
    "country_code": "bg",
    "phone": "+359888123456"
  },
  "email": "customer@example.com"
}
```

---

### Add Promotions / Discount Codes

```
POST /store/carts/:cart_id/promotions
```

**Body**:
```json
{
  "promo_codes": ["SUMMER20"]
}
```

---

## Checkout

### List Shipping Options

```
GET /store/shipping-options?cart_id=cart_01ABC
```

**Response** `200`:
```json
{
  "shipping_options": [
    {
      "id": "so_01ABC...",
      "name": "Standard Shipping",
      "amount": 1000,
      "provider_id": "manual_manual",
      "type": { "label": "Standard", "description": "Ship in 2-3 days.", "code": "standard" }
    },
    {
      "id": "so_01DEF...",
      "name": "Express Shipping",
      "amount": 1000,
      "provider_id": "manual_manual",
      "type": { "label": "Express", "description": "Ship in 24 hours.", "code": "express" }
    }
  ]
}
```

---

### Add Shipping Method

```
POST /store/carts/:cart_id/shipping-methods
```

**Body**:
```json
{
  "option_id": "so_01ABC...",
  "data": {}
}
```

---

### Initialize Payment Session (Stripe)

```
POST /store/payment-collections/:payment_collection_id/payment-sessions
```

**Body**:
```json
{
  "provider_id": "pp_stripe_stripe"
}
```

The `payment_collection_id` comes from the cart object after shipping is set.

**Response** includes the Stripe `client_secret` needed for Stripe Elements.

---

### Complete Checkout

```
POST /store/carts/:cart_id/complete
```

**Response** `200`:
```json
{
  "type": "order",
  "order": {
    "id": "order_01ABC...",
    "display_id": 1,
    "email": "customer@example.com",
    "status": "pending",
    "items": [...],
    "total": 10500,
    "currency_code": "eur"
  }
}
```

**Errors**:
- `422` — checkout cannot complete (missing address, payment not authorized, etc.)

---

## Delivery Helpers

These routes are UX helpers only. Checkout totals and selected shipping methods still come from Medusa core routes:

```http
GET /store/shipping-options?cart_id=cart_...
POST /store/carts/:cart_id/shipping-methods
```

### Courier Offices

```http
GET /store/delivery/offices?provider=econt&city=sofia
```

**Response** `200`:
```json
{
  "provider": "econt",
  "available": false,
  "offices": [],
  "message": "ECONT is not enabled for this environment."
}
```

### Courier Quote

```http
POST /store/delivery/quote
```

**Body**:
```json
{
  "provider": "econt",
  "service_type": "office",
  "cart_id": "cart_...",
  "office_id": "123",
  "currency_code": "eur"
}
```

**Response** `200`:
```json
{
  "quote": {
    "provider": "econt",
    "service_type": "office",
    "available": false,
    "amount": null,
    "currency_code": "eur",
    "messages": ["ECONT is not enabled for this environment."]
  }
}
```

---

## Orders

### List Orders (authenticated customer)

```
GET /store/orders
```

**Auth**: Required

**Query Parameters**: `limit`, `offset`

---

### Get Order Detail

```
GET /store/orders/:id
```

**Auth**: Required

---

### Get Tracking

```http
GET /store/orders/:id/tracking?email=customer@example.com
```

**Auth**: Not required, but the order email query must match the order. This supports guest checkout tracking without exposing order data by ID alone.

**Response** `200`:
```json
{
  "tracking": {
    "order_id": "order_01ABC...",
    "display_id": 1001,
    "provider": "manual",
    "status": "not_shipped",
    "labels": [],
    "events": [{ "status": "not_shipped", "label": "Not shipped yet" }]
  }
}
```

---

## Regions & Currencies

### List Regions

```
GET /store/regions
```

**Auth**: Not required

**Response** `200`:
```json
{
  "regions": [
    {
      "id": "reg_01ABC...",
      "name": "Europe",
      "currency_code": "eur",
      "countries": [
        { "iso_2": "bg", "name": "Bulgaria" },
        { "iso_2": "de", "name": "Germany" }
      ]
    }
  ]
}
```

Use the `region_id` for pricing context throughout the storefront.

---

## Product Categories & Collections

### List Categories

```
GET /store/product-categories
```

**Response** `200`:
```json
{
  "product_categories": [
    {
      "id": "cat_01ABC...",
      "name": "Shirts",
      "handle": "shirts",
      "is_active": true,
      "parent_category_id": null
    }
  ]
}
```

---

### List Collections

```
GET /store/collections
```

---

## TypeScript Types

```typescript
// ─── Auth ───────────────────────────────────────────────────
interface AuthResponse {
  token: string
}

// ─── Customer ───────────────────────────────────────────────
interface Customer {
  id: string
  email: string
  first_name: string | null
  last_name: string | null
  phone: string | null
  has_account: boolean
  addresses: Address[]
  created_at: string
  updated_at: string
}

interface Address {
  id: string
  first_name: string | null
  last_name: string | null
  address_1: string | null
  address_2: string | null
  city: string | null
  postal_code: string | null
  country_code: string | null
  phone: string | null
  is_default_shipping: boolean
}

// ─── Products ───────────────────────────────────────────────
interface Product {
  id: string
  title: string
  handle: string
  subtitle: string | null
  description: string | null
  material: string | null
  thumbnail: string | null
  status: "published" | "draft"
  created_at: string
  categories: { name: string; handle: string }[]
  images: { url: string; rank?: number }[]
  options: { title: string; values: string[] }[]
  variants: Variant[]
}

interface Variant {
  id: string
  title: string
  sku: string | null
  calculated_price?: {
    calculated_amount: number
    original_amount: number
    currency_code: string
  }
}

// ─── Filtered Products (custom endpoint) ────────────────────
interface FilteredProductsResponse {
  products: SlimProduct[]
  count: number
  limit: number
  offset: number
  facets: Facets
}

interface SlimProduct {
  id: string
  title: string
  handle: string
  subtitle: string | null
  material: string | null
  created_at: string
  categories: { name: string; handle: string }[]
  images: { url: string; rank: number }[]
  options: { title: string; values: string[] }[]
  price: {
    calculated_amount: number
    original_amount: number
    currency_code: string
  } | null
}

interface Facets {
  categories: { handle: string; name: string; count: number }[]
  fabrics: { value: string; count: number }[]
  fits: { value: string; count: number }[]
  colors: { value: string; count: number; hex?: string }[]
  sizes: { value: string; count: number }[]
}

// ─── Batch Pricing ──────────────────────────────────────────
interface BatchPriceRequest {
  ids: string[]
  region_id?: string
  currency_code?: string
}

interface BatchPriceResponse {
  prices: Record<string, {
    calculated_amount: number
    original_amount: number
    currency_code: string
  } | null>
}

// ─── Search Config ──────────────────────────────────────────
interface SearchConfig {
  host: string
  apiKey: string
  indexName: string
}

// ─── Wishlist ───────────────────────────────────────────────
interface WishlistResponse {
  wishlist_items: WishlistItem[]
  count: number
  offset: number
  limit: number
}

interface WishlistItem {
  id: string
  product_id: string
  created_at: string
  product: {
    id: string
    title: string
    handle: string
    thumbnail: string | null
    status: string
    images: { url: string }[]
  }
}

interface WishlistAddRequest {
  product_id: string
}

interface WishlistAddResponse {
  wishlist_item: {
    id: string
    customer_id: string
    product_id: string
    created_at: string
    updated_at: string
    deleted_at: string | null
  }
}

interface WishlistDeleteResponse {
  product_id: string
  object: "wishlist_item"
  deleted: true
}

// ─── Region ─────────────────────────────────────────────────
interface Region {
  id: string
  name: string
  currency_code: string
  countries: { iso_2: string; name: string }[]
}

// ─── Cart ───────────────────────────────────────────────────
interface Cart {
  id: string
  region_id: string
  email: string | null
  items: LineItem[]
  total: number
  subtotal: number
  shipping_total: number
  tax_total: number
  discount_total: number
  shipping_address: Address | null
  payment_collection: PaymentCollection | null
}

interface LineItem {
  id: string
  title: string
  quantity: number
  unit_price: number
  total: number
  variant_id: string
  thumbnail: string | null
}

interface PaymentCollection {
  id: string
  payment_sessions: PaymentSession[]
}

interface PaymentSession {
  id: string
  provider_id: string
  data: Record<string, any>  // contains client_secret for Stripe
}

// ─── Order ──────────────────────────────────────────────────
interface Order {
  id: string
  display_id: number
  email: string
  status: string
  items: OrderItem[]
  total: number
  subtotal: number
  shipping_total: number
  tax_total: number
  currency_code: string
  shipping_address: Address | null
  created_at: string
}

interface OrderItem {
  id: string
  title: string
  quantity: number
  unit_price: number
  total: number
  thumbnail: string | null
}

// ─── Errors ─────────────────────────────────────────────────
class ApiError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message)
  }
}

class AuthError extends ApiError {
  constructor(message = "Unauthorized") {
    super(401, message)
  }
}
```

---

## Quick Reference: All Custom Endpoints

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `GET` | `/store/products/filtered` | No | Filtered product listing with facets |
| `POST` | `/store/products/prices` | No | Batch price lookup by product IDs |
| `GET` | `/store/search/config` | No | Meilisearch client config |
| `GET` | `/store/wishlist` | Yes | List customer's favorites |
| `POST` | `/store/wishlist` | Yes | Add product to favorites |
| `DELETE` | `/store/wishlist/:product_id` | Yes | Remove product from favorites |

All other endpoints (`/store/products`, `/store/carts`, `/store/customers`, etc.)
are standard Medusa v2 Store API — see the
[official docs](https://docs.medusajs.com/api/store) for full reference.

```
You are working on the Rivara premium shirts storefront (Astro-based, deployed at
rivara-shirts.netlify.app) that connects to a Medusa v2.13 backend.

Read docs/storefront-api-reference.md in the backend repo — it contains the complete
API reference with every endpoint, response shape, error code, and TypeScript types
you'll need.

The storefront ALREADY has most features working:
- Product listing with filtering (categories, colors, sizes, fabrics, fits)
- Product detail pages
- Cart (add, update, remove items)
- Checkout flow with Stripe payment
- Shipping option selection
- Region/currency handling
- Product search via Meilisearch

What NEEDS to be implemented or verified:

## 1. Customer Registration & Login (MUST IMPLEMENT)

The backend auth flow is:
1. Register: POST /auth/customer/emailpass/register → returns { token }
   - This token has an EMPTY actor_id — it's just an auth identity
2. Create profile: POST /store/customers with that token → creates the customer record
3. Login: POST /auth/customer/emailpass → returns { token } with full actor_id
4. All authenticated requests use: Authorization: Bearer <token>

IMPORTANT: Every /store/* request MUST include the x-publishable-api-key header.

Implement:
- Registration page/modal with email + password + first_name + last_name
  - Call register endpoint, then immediately call POST /store/customers
  - Store the JWT token (httpOnly cookie preferred, localStorage as fallback)
  - On success, redirect to account page or previous page
  - Handle 409 (email already exists) — show "Email already registered, try logging in"
- Login page/modal with email + password
  - Call POST /auth/customer/emailpass
  - Store the JWT token
  - Handle 401 — show "Invalid email or password"
- Logout
  - Call DELETE /auth/session
  - Clear stored token regardless of response
  - Redirect to home
- Auth state management
  - On app load, check for stored token
  - If token exists, call GET /store/customers/me to validate it
  - If 401, clear the token (expired)
  - Make auth state available globally (context/store)
- Protected route handling
  - Wishlist, order history, profile pages require auth
  - If not authenticated, redirect to login with a return URL

## 2. Customer Account Pages (MUST IMPLEMENT)

- Profile page: GET /store/customers/me — show name, email, phone
  - Edit form: POST /store/customers/me with updated fields
- Address book: GET /store/customers/me (addresses are included)
  - Add: POST /store/customers/me/addresses
  - Edit: POST /store/customers/me/addresses/:id
  - Delete: DELETE /store/customers/me/addresses/:id
  - Mark default shipping address
- Order history: GET /store/orders — list past orders with display_id, date, total, status
  - Order detail: GET /store/orders/:id — full order with items, shipping address

## 3. Wishlist / Favorites (MUST IMPLEMENT)

Three endpoints, all require authentication:
- GET /store/wishlist — list favorites with product data (paginated)
- POST /store/wishlist — body: { product_id: "prod_xxx" } — idempotent (safe to call twice)
- DELETE /store/wishlist/:product_id — remove by product ID

Implement:
- Heart icon on every product card (listing pages, search results, related products)
  - Filled heart = in wishlist, empty heart = not in wishlist
  - On app load (if authenticated), fetch GET /store/wishlist and cache product IDs
    in a Set for O(1) lookup
  - Toggle: if in set → DELETE, if not → POST
  - Optimistic UI: toggle the heart immediately, revert on error
  - If not authenticated, clicking heart should open login modal/redirect with return
- Wishlist page (/account/wishlist or /favorites)
  - Grid of product cards from GET /store/wishlist
  - Each card shows: thumbnail, title, price (fetch via POST /store/products/prices
    with the product IDs and region_id), remove button
  - Empty state: "No favorites yet — browse our collection"
  - Link to product detail page on click

Recommended pattern:
```typescript
let wishlistIds = new Set<string>()

async function loadWishlist() {
  const data = await medusaFetch("/store/wishlist")
  wishlistIds = new Set(data.wishlist_items.map(item => item.product_id))
  return data
}

function isInWishlist(productId: string): boolean {
  return wishlistIds.has(productId)
}

async function toggleWishlist(productId: string) {
  if (isInWishlist(productId)) {
    wishlistIds.delete(productId) // optimistic
    try {
      await medusaFetch(`/store/wishlist/${productId}`, { method: "DELETE" })
    } catch {
      wishlistIds.add(productId) // revert
    }
  } else {
    wishlistIds.add(productId) // optimistic
    try {
      await medusaFetch("/store/wishlist", {
        method: "POST",
        body: JSON.stringify({ product_id: productId }),
      })
    } catch {
      wishlistIds.delete(productId) // revert
    }
  }
}

## 4. Verify Existing Integrations (CHECK & FIX IF NEEDED)
Review these existing features and fix any issues:

Cart: Verify cart persists across page loads (cart_id in localStorage/cookie). Verify adding to cart works with the correct variant_id. Verify quantity updates and line item removal work. Verify cart totals update correctly.

Checkout: Verify the full flow works end to end:

Cart has items
Shipping address is set (POST /store/carts/:id with shipping_address + email)
Shipping options load (GET /store/shipping-options?cart_id=xxx)
Shipping method selected (POST /store/carts/:id/shipping-methods)
Payment session initialized with Stripe provider
Stripe Elements renders and payment is authorized
Cart completed (POST /store/carts/:id/complete)
Order confirmation page shows with order details
Product filtering: Verify the /store/products/filtered endpoint is being used with proper query params (category_handle, color, size, fabric, fit, sort, region_id for pricing). Verify facet counts update correctly when filters change.

Search: Verify Meilisearch client-side search works (GET /store/search/config to initialize). If search config returns 503, verify graceful fallback.

## 5. Error Handling (MUST IMPLEMENT GLOBALLY)
Create a reusable fetch wrapper:

Add x-publishable-api-key header to ALL /store requests
Add Authorization: Bearer header when token exists
On 401: clear token, redirect to login (or show login modal)
On 4xx: parse error message from { message } response body, show to user
On 5xx: show generic "Something went wrong, please try again"
Network errors: show "Check your connection"
Technical Notes
All prices from the API are in MINOR UNITS (cents): 9500 = 95.00 EUR
Always pass region_id when fetching products/prices for correct currency
The publishable API key is required on every /store/* request
JWT tokens expire based on JWT_EXPIRES_IN (default: 1 day)
Wishlist POST is idempotent — calling it twice with same product_id is safe
Wishlist DELETE uses product_id (not wishlist item id) — FE-friendly
Products that are unpublished are automatically filtered from wishlist responses

How guest checkout works
The cart stores everything needed for an order directly on itself — email, shipping_address, billing_address, line items, payment sessions. When POST /store/carts/:id/complete runs, it creates the order from that cart data. The customer_id on the order is optional — if no customer is linked, it's a guest order. The order confirmation email still goes out because the cart has an email field.

The FE flow for guests
Create cart (no auth)
Add items (no auth)
At checkout, collect email + shipping address → POST /store/carts/:id with { email, shipping_address }
Select shipping → payment → complete
Show order confirmation page
If a logged-in customer is going through checkout, the FE can optionally call POST /store/carts/:id/customer to link the cart to their account — this means the order shows up in their order history. But it's not required for the purchase to succeed.

Bottom line: You don't need to touch anything on the backend. Guest checkout is fully functional. The FE just needs to make sure it collects the customer's email during checkout (since there's no account to pull it from).
```