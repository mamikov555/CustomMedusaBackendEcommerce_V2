# Econt integration (planning guide)

This backend template ships an **Econt fulfillment provider skeleton**, but not a finished Econt API client. Manual shipping remains the default production path. Use this document when you implement real **office + door** delivery for Bulgaria (and follow-on countries Econt serves). Official API overview: [Econt SOAP/JSON API for developers](https://www.econt.com/developers/soap-json-api.html).

---

## What Econt’s API gives you

From Econt’s developer documentation, typical capabilities include:

- Creating and confirming **waybills** (shipping labels)
- **Offices** list (for pickup)
- Cities / streets (for **door** delivery and validation)
- **Price** calculation for a shipment
- Shipment **tracking**
- **Cash on delivery** alignment (наложен платеж) at the courier level — coordinate with how you model COD in Medusa (Stripe vs manual) so totals match what Econt expects

Requests use **HTTP POST** with **HTTP Basic** authentication. Econt documents a **demo** environment separate from **production** (real labels and couriers).

---

## Environments (from Econt docs)

| Environment | Base (typical) | Notes |
|-------------|----------------|--------|
| Demo / test | `https://demo.econt.com/ee/services/` | Use demo credentials from Econt’s developer page |
| Production | `https://ee.econt.com/services/` | Real account; creating shipments has real effects |

Always confirm the exact URLs and credential process with Econt’s current documentation and your contract.

---

## Env vars

```bash
ENABLE_ECONT=true
ECONT_USERNAME=...
ECONT_PASSWORD=...
# Optional: explicit base URL override if Econt gives you a different endpoint
ECONT_API_URL=https://ee.econt.com/services/
ECONT_DEMO=false
```

`medusa-config.ts` registers the Econt provider only when `ENABLE_ECONT=true` and credentials exist. Store secrets only in server-side env (Railway), never in the storefront.

---

## How this fits Medusa v2

1. **Fulfillment module**  
   The template includes `src/modules/fulfillment-econt/` as a Medusa fulfillment provider skeleton. Replace the placeholder service behavior with a real Econt client that creates the waybill and stores **tracking number** / Econt shipment id on fulfillment data and labels.

2. **Shipping options**  
   Model at least two customer-facing options, for example:

   - Econt — **office** (customer picks an office; you send `office_code` or id to Econt)
   - Econt — **door** (full address; optional Econt address validation API)

   Prices can be **flat** initially, then replaced or adjusted by **live quotes** from Econt’s pricing API when your provider implements it.

3. **Cart / checkout data**  
   Medusa shipping options are the checkout source of truth. The storefront should send the chosen **office id** (or door address already on the cart) as `data` when selecting the cart shipping method, so the fulfillment provider can read it later.

4. **Stripe vs COD**  
   - **Card (Stripe):** paid online; Econt shipment may still carry “no COD” or only declared value, depending on your process.  
   - **COD:** often **manual** payment provider in Medusa + **наложен платеж** on the Econt shipment. Keep **one source of truth** for the amount to collect.

---

## Implementation order (practical)

1. Manual fulfillment + flat rates (already possible) while the storefront launches.
2. Replace the Econt provider skeleton with a real API client.
3. Implement `GET /store/delivery/offices?provider=econt&city=...` by proxying Econt office search (hide credentials on the server).
4. Implement `POST /store/delivery/quote` if live pre-checkout quotes are required.
5. Create labels from the Medusa fulfillment provider when staff/processes create fulfillments.
6. Return tracking from fulfillment labels through `GET /store/orders/:id/tracking?email=...`.

---

## Speedy

Use the same pattern: second fulfillment provider skeleton at `src/modules/fulfillment-speedy/`, `ENABLE_SPEEDY`, separate credentials, and separate option types. Keep providers isolated so one client can enable Econt only, another both.

---

## References

- [Econt SOAP/JSON API](https://www.econt.com/developers/soap-json-api.html) — authentication, endpoints, shipment structure  
- [Medusa fulfillment module](https://docs.medusajs.com/resources/commerce-modules/fulfillment) — providers and shipping options  
