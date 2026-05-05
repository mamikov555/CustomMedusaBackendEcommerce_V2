import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import {
  isDeliveryProvider,
  normalizeDeliveryProvider,
  type DeliveryProviderId,
} from "../../../../lib/delivery"

function courierEnabled(provider: DeliveryProviderId): boolean {
  if (provider === "manual") {
    return true
  }

  const prefix = provider.toUpperCase()
  return (
    process.env[`ENABLE_${prefix}`] === "true" &&
    !!process.env[`${prefix}_USERNAME`] &&
    !!process.env[`${prefix}_PASSWORD`]
  )
}

/**
 * UX helper for courier office search.
 *
 * Medusa shipping options remain the checkout source of truth. This route only
 * gives the storefront a stable shape to render office pickup UIs once a real
 * courier API client is plugged in.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const rawProvider = req.query.provider
  if (rawProvider && !isDeliveryProvider(rawProvider)) {
    return res.status(400).json({
      message: "Unsupported delivery provider",
      supported_providers: ["econt", "speedy"],
    })
  }

  const provider = normalizeDeliveryProvider(rawProvider, "econt")
  if (provider === "manual") {
    return res.json({
      provider,
      available: false,
      offices: [],
      message: "Manual shipping does not expose pickup offices.",
    })
  }

  const enabled = courierEnabled(provider)
  return res.json({
    provider,
    available: enabled,
    query: {
      city: req.query.city ? String(req.query.city) : undefined,
      country_code: req.query.country_code
        ? String(req.query.country_code)
        : undefined,
      q: req.query.q ? String(req.query.q) : undefined,
    },
    offices: [],
    message: enabled
      ? `${provider.toUpperCase()} office lookup is ready for a real courier API client.`
      : `${provider.toUpperCase()} is not enabled for this environment.`,
  })
}

