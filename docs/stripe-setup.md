# Stripe setup (Medusa v2 template)

Use this checklist for each new client deployment. Official reference: [Stripe Module Provider](https://docs.medusajs.com/resources/commerce-modules/payment/payment-provider/stripe).

---

## 1. Create or choose a Stripe account

- **Sandbox / test checkout:** use [Test mode](https://docs.stripe.com/test-mode) in the Stripe Dashboard. Keys start with `sk_test_` and `pk_test_`.
- **Production:** use Live mode keys (`sk_live_`, `pk_live_`). The storefront only needs the **publishable** key; this backend needs the **secret** key.

You can use one Stripe account for experiments and separate accounts per client if you want clean accounting and access control.

---

## 2. API keys (backend)

1. Open Stripe Dashboard → **Developers** → **API keys**.
2. Copy the **Secret key** (test or live).

In your `.env` for local development, or Railway environment variables for production:

```bash
STRIPE_API_KEY=sk_test_...   # or sk_live_... in production
```

Restart the Medusa process after changing env vars.

This repo **registers the Stripe provider only when `STRIPE_API_KEY` is set** (`medusa-config.ts`). If the key is missing, the app still starts; only **manual / system default** payment (e.g. cash on delivery) is available.

---

## 3. Webhooks (required for deployed backends)

Medusa exposes a webhook URL per provider. For **basic card payments** with provider id `stripe` in config, the path is:

`https://<YOUR_MEDUSA_HOST>/hooks/payment/stripe_stripe`

1. Stripe Dashboard → **Developers** → **Webhooks** → **Add endpoint**.
2. URL: `https://<YOUR_MEDUSA_HOST>/hooks/payment/stripe_stripe` (replace with your real `MEDUSA_BACKEND_URL` host, no trailing slash on the path).
3. Subscribe to events (from Medusa docs):

   - `payment_intent.amount_capturable_updated`
   - `payment_intent.succeeded`
   - `payment_intent.payment_failed`
   - `payment_intent.partially_funded`

4. After saving, open the endpoint and copy the **Signing secret** (`whsec_...`).

Set:

```bash
STRIPE_WEBHOOK_SECRET=whsec_...
```

**Local development:** use the [Stripe CLI](https://docs.stripe.com/stripe-cli) to forward webhooks to `http://localhost:9000/hooks/payment/stripe_stripe`, or test without webhooks only for limited flows. Production and real storefront tests should use a public URL or tunnel.

---

## 4. Region and payment methods in Admin

1. Open Medusa Admin → **Settings** → **Regions** → edit the region used by the storefront.
2. Ensure **payment providers** include:
   - **System default** (`pp_system_default`) — offline methods such as **cash on delivery** (you confirm/capture in Admin or your process).
   - **Stripe** (`pp_stripe_stripe`) — card payments, once `STRIPE_API_KEY` is set and the app has been restarted.

See also: [Edit region details (user guide)](https://docs.medusajs.com/user-guide/settings/regions#edit-region-details).

---

## 5. Seed script and `pp_stripe_stripe`

`src/scripts/seed.ts` adds `pp_stripe_stripe` to the seeded region **only if `STRIPE_API_KEY` is set** when you run:

```bash
yarn seed
```

If you seeded without Stripe and later add keys, either re-run seed on a fresh DB (only if acceptable) or enable Stripe on the region manually in Admin (recommended for existing databases).

---

## 6. Storefront (not in this repo)

- Publishable key (`pk_test_` / `pk_live_`) lives in the **frontend** env (e.g. Netlify).
- Follow Medusa’s checkout flow: [Add Stripe during checkout](https://docs.medusajs.com/storefront-development/checkout/payment/stripe).

**Test cards:** [Stripe testing](https://docs.stripe.com/testing) (e.g. `4242 4242 4242 4242` with any future expiry and any CVC in test mode).

---

## 7. Quick verification

1. `STRIPE_API_KEY` (+ `STRIPE_WEBHOOK_SECRET` if public URL) set; Medusa restarted.
2. Region has Stripe + system default providers.
3. Storefront completes a **test** payment; order appears in Admin and Stripe Dashboard shows the PaymentIntent.
4. Webhook deliveries in Stripe show **200** responses from Medusa.

---

## Related env vars (template)

| Variable | Purpose |
|----------|---------|
| `STRIPE_API_KEY` | Secret key; enables Stripe module registration |
| `STRIPE_WEBHOOK_SECRET` | Verifies webhook signatures from Stripe |
| `MEDUSA_BACKEND_URL` | Public base URL for webhook configuration |
| `STORE_CORS` | Must include your storefront origin (e.g. Netlify) |

---

## Frontend team

Implementation guide (Store API, publishable key, Stripe + COD): [storefront-checkout.md](./storefront-checkout.md).
