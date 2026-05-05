import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import {
  buildUnavailableQuote,
  isDeliveryProvider,
  normalizeDeliveryProvider,
  type DeliveryProviderId,
  type DeliveryQuoteInput,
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
 * UX helper for estimated courier quotes.
 *
 * Use Medusa's /store/shipping-options and cart shipping-method endpoints for
 * checkout totals. This route is only a stable FE contract for future courier
 * API quote previews.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const body = (req.body ?? {}) as Partial<DeliveryQuoteInput>
  const rawProvider = body.provider

  if (!isDeliveryProvider(rawProvider)) {
    return res.status(400).json({
      message: "A supported provider is required",
      supported_providers: ["manual", "econt", "speedy"],
    })
  }

  const input: DeliveryQuoteInput = {
    ...body,
    provider: normalizeDeliveryProvider(rawProvider),
  }

  if (input.provider === "manual") {
    return res.json({
      quote: buildUnavailableQuote(
        { ...input, service_type: "manual" },
        "Manual shipping quotes are returned by Medusa shipping options during checkout."
      ),
    })
  }

  const enabled = courierEnabled(input.provider)
  return res.json({
    quote: buildUnavailableQuote(
      input,
      enabled
        ? `${input.provider.toUpperCase()} quote calculation is ready for a real courier API client.`
        : `${input.provider.toUpperCase()} is not enabled for this environment.`
    ),
  })
}

