# Storefront integration — Medusa Store API + Stripe

Hand this document to the **frontend team**. The backend is **Medusa v2** (headless): all commerce flows use Medusa’s **Store API** (`/store/*`). There is no custom “Stripe REST API” in this repo — Stripe is used **through** Medusa’s payment sessions and webhooks.

**Official references (bookmark these):**

- [Store API reference](https://docs.medusajs.com/api/store) — all HTTP routes
- [Storefront development](https://docs.medusajs.com/resources/storefront-development) — guides (cart, checkout, payment)
- [Payment with Stripe](https://docs.medusajs.com/resources/storefront-development/checkout/payment/stripe) — React-oriented; same flow for Astro/Vue/etc.
- [Medusa JS SDK](https://docs.medusajs.com/resources/js-sdk) — optional but recommended (`@medusajs/js-sdk`)

**Backend checklist (ops / BE):** [Stripe setup](./stripe-setup.md) — secret key, webhooks, region providers.

---

## What the frontend should confirm with the backend team

Use this as a **sign-off list**. FE owns Netlify env vars; BE / DevOps owns the Medusa server and Admin.

| # | Item | Who confirms | How to verify |
|---|------|----------------|---------------|
| 1 | **`STORE_CORS` includes the storefront origin** | **BE / DevOps** | On the server: `STORE_CORS` contains the exact storefront URL (e.g. `https://revara-shirts.netlify.app`). No trailing slash issues: origin must match what the browser sends. After deploy, `GET /store/products` from the browser must not be blocked by CORS. |
| 2 | **Regions have `pp_stripe_stripe` and `pp_system_default`** | **BE** (Admin) | **Medusa Admin → Settings → Regions → [your region] → Payment providers:** both **Stripe** (`pp_stripe_stripe`) and **System default** (`pp_system_default`) enabled. **Note:** Backend must have `STRIPE_API_KEY` set and Medusa restarted, or Stripe will not register. |
| 3 | **Shipping options exist for your regions** | **BE** (Admin) | **Settings → Locations & shipping** (and related): shipping options linked to the stock location / fulfillment set for the countries you sell to. Seed ships with **manual** fulfillment (`manual_manual`) and sample options; adjust in Admin if you add countries or change prices. Econt/Speedy provider skeletons are optional and should only be enabled with credentials. |
| 4 | **Stripe webhooks** | **BE / DevOps** | Per [stripe-setup.md](./stripe-setup.md): Stripe Dashboard → destination URL `{MEDUSA_BACKEND_URL}/hooks/payment/stripe_stripe`, correct events, `STRIPE_WEBHOOK_SECRET` on the server. Stripe dashboard shows successful deliveries (HTTP **200**). |
| 5 | **`PUBLIC_STRIPE_PUBLISHABLE_KEY` on Netlify** | **FE** (with keys from Stripe) | **Not** a BE task. FE adds `pk_test_...` or `pk_live_...` in Netlify env. **Mode must match:** if backend uses `sk_test_`, FE uses `pk_test_`; if backend uses `sk_live_`, FE uses `pk_live_`. |
| 6 | **Publishable Medusa key** | **BE / FE** | BE creates a key in **Admin → Publishable API keys** (or seed); FE stores it in env and sends `x-publishable-api-key` on every `/store` request. |

**Copy-paste reply for FE:**

> CORS, regions, shipping, and webhooks are **backend / ops**; we confirm (1)–(4) and (6) for the Medusa URL you use. **(5)** is on your side: add `PUBLIC_STRIPE_PUBLISHABLE_KEY` (or your framework’s name) in Netlify and keep test/live mode aligned with our Stripe secret key.

---

## 1. What the frontend must configure

| Item | Where | Notes |
|------|--------|------|
| Medusa base URL | FE env `PUBLIC_MEDUSA_BACKEND_URL` | No trailing slash. Example: `https://api.yourstore.com`. If a framework requires another public prefix, map it from this canonical template name. |
| **Publishable API key** | FE env, e.g. `PUBLIC_MEDUSA_PUBLISHABLE_KEY` | Created in **Medusa Admin → Settings → Publishable API keys** (or seed). **Never** use the admin secret key in the browser. |
| Stripe **publishable** key | FE env, e.g. `PUBLIC_STRIPE_PUBLISHABLE_KEY` | Dashboard → Developers → API keys → **Publishable** key (`pk_test_...` / `pk_live_...`). Pairs with backend `STRIPE_API_KEY` (secret). |
| CORS | Backend env `STORE_CORS` | Must include your storefront origin (e.g. `https://revara-shirts.netlify.app`). |

Every request to `/store/*` must send:

```http
x-publishable-api-key: <your_publishable_key_token>
```

If you use [@medusajs/js-sdk](https://docs.medusajs.com/resources/js-sdk), pass `publishableKey` in the SDK config so the header is set automatically.

---

## 2. End-to-end checkout flow (conceptual)

Implement in this order (Medusa validates prerequisites at each step):

1. **Region / sales channel** — Cart is scoped by region and sales channel (via publishable key). Set [region](https://docs.medusajs.com/resources/storefront-development/checkout/region) on the cart as required.
2. **Line items** — Add variants to the cart ([cart line items](https://docs.medusajs.com/resources/storefront-development/cart)).
3. **Customer (optional)** — Guest checkout is supported (email on cart). Logged-in customers use [customer auth](https://docs.medusajs.com/resources/storefront-development/customers) (JWT / session per Medusa docs).
4. **Addresses** — [Shipping](https://docs.medusajs.com/resources/storefront-development/checkout/address) and billing as required by your flow.
5. **Shipping methods** — [Select shipping option](https://docs.medusajs.com/resources/storefront-development/checkout/shipping) for the cart. Medusa shipping options are the source of truth; Econt/Speedy office data should be sent as shipping method `data` only when those providers are enabled for a client.
6. **Payment collection** — Medusa creates a **payment collection** on the cart when you reach the payment step.
7. **Payment sessions** — Call Medusa to create sessions for the providers you offer (Stripe + manual/COD). See [Initialize payment sessions](https://docs.medusajs.com/api/store#payment-collections_postpaymentcollectionsidpaymentsessions) in the Store API reference.
8. **Stripe UI** — For the session whose `provider_id` starts with `pp_stripe_`, read `client_secret` from the session `data` (see Medusa Stripe guide). Use [Stripe.js](https://stripe.com/docs/js) / Payment Element or Card Element, then confirm the payment.
9. **Complete cart** — [Complete cart](https://docs.medusajs.com/api/store#carts_postcartsidcomplete) after successful Stripe confirmation (or after choosing manual/COD per flow). Response is either an **order** or an **error** payload — handle both.

Exact route paths and payloads are in the [Store API reference](https://docs.medusajs.com/api/store); the JS SDK exposes typed methods (e.g. cart, payment collection, complete).

---

## 3. Payment methods in this project

| Method | Medusa provider id (typical) | Frontend behavior |
|--------|------------------------------|-------------------|
| Card (Stripe) | `pp_stripe_stripe` (and other `pp_stripe_*` if enabled) | Initialize Stripe payment session → show Stripe Elements → confirm → **complete cart**. |
| Cash on delivery / offline | `pp_system_default` (system default / manual) | Select manual provider → **no** Stripe `client_secret` → complete cart per Medusa manual flow (no card capture). |

UI should list providers returned for the cart’s region and let the user pick one. Example pattern (from Medusa docs): branch on `payment_session.provider_id.startsWith("pp_stripe_")` vs system default.

---

## 4. Stripe implementation details

- Load Stripe with the **publishable** key: `@stripe/stripe-js` / `@stripe/react-stripe-js` (if React).
- Use the **`client_secret`** from the active Medusa **payment session** `data` for the Stripe session — do not create PaymentIntents directly against Stripe for the order total; Medusa owns the payment session.
- After `stripe.confirmCardPayment` / Payment Element confirmation succeeds, call **complete cart** on Medusa.
- **Webhooks** are server-side only (Stripe → Medusa). The storefront does not call the webhook URL.
- **Test mode:** use `pk_test_` / `sk_test_` on FE/BE respectively; use [Stripe test cards](https://docs.stripe.com/testing).

**Zero cart total:** Stripe may not create a payment session for **0** total. For 100% discount or free orders, use the **manual** provider or follow Medusa’s troubleshooting in the [Stripe storefront guide](https://docs.medusajs.com/resources/storefront-development/checkout/payment/stripe).

---

## 5. COD (cash on delivery)

No Stripe UI. User selects the **system default / manual** payment provider, you create the appropriate payment session (if required) and **complete the cart** without `confirmCardPayment`. Operations collects payment outside Stripe; Medusa order still tracks totals.

---

## 6. Currencies (EUR + BGN)

The store supports **EUR** (default) and **BGN** in seed/config. The **cart** uses one currency at a time. Dual display (EUR and BGN labels) is a **presentation** concern: use your own rate or backend metadata for conversion copy; Medusa stores amounts in the cart’s currency.

---

## 7. Custom routes on this backend (optional)

This repo exposes helper endpoints for search/filtering and delivery UX. **Checkout itself** still uses core Medusa cart, shipping option, payment collection, and complete-cart endpoints.

Delivery helper routes:

```http
GET /store/delivery/offices?provider=econt&city=sofia
POST /store/delivery/quote
GET /store/orders/:id/tracking?email=customer@example.com
```

Office and quote helpers return stable storefront shapes for future courier clients. They do not replace `GET /store/shipping-options?cart_id=...` or `POST /store/carts/:id/shipping-methods`.

---

## 8. Quick verification

1. `GET {BACKEND}/store/products` with `x-publishable-api-key` → **200**.
2. Cart created and updated via Store API.
3. Payment sessions created for `pp_stripe_stripe` when Stripe is enabled on the region.
4. Test payment with `pk_test_` completes and **complete cart** returns an **order** object.

If (1) fails with CORS, fix `STORE_CORS` on the server. If payment sessions fail, confirm region has Stripe enabled in Admin and backend has `STRIPE_API_KEY` set ([stripe-setup](./stripe-setup.md)).
