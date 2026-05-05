import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  createEmptyTracking,
  type DeliveryTracking,
  type DeliveryTrackingEvent,
  type DeliveryTrackingLabel,
} from "../../../../../lib/delivery"

function toIsoString(value: unknown): string | undefined {
  if (!value) {
    return undefined
  }

  const date = new Date(String(value))
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString()
}

function providerFromFulfillment(providerId?: string): string {
  if (!providerId) {
    return "manual"
  }

  if (providerId.includes("econt")) {
    return "econt"
  }

  if (providerId.includes("speedy")) {
    return "speedy"
  }

  if (providerId.includes("manual")) {
    return "manual"
  }

  return providerId
}

function buildTracking(order: any): DeliveryTracking {
  const fulfillments = order.fulfillments ?? []
  const firstFulfillment = fulfillments[0]

  if (!firstFulfillment) {
    return createEmptyTracking(order.id, "manual", order.display_id)
  }

  const labels: DeliveryTrackingLabel[] = fulfillments.flatMap(
    (fulfillment: any) =>
      (fulfillment.labels ?? []).map((label: any) => ({
        tracking_number: label.tracking_number ?? undefined,
        tracking_url: label.tracking_url ?? undefined,
        label_url: label.label_url ?? undefined,
      }))
  )

  const events: DeliveryTrackingEvent[] = []
  for (const fulfillment of fulfillments) {
    if (fulfillment.created_at) {
      events.push({
        status: "created",
        label: "Fulfillment created",
        occurred_at: toIsoString(fulfillment.created_at),
      })
    }

    if (fulfillment.shipped_at) {
      events.push({
        status: "shipped",
        label: "Order shipped",
        occurred_at: toIsoString(fulfillment.shipped_at),
      })
    }

    if (fulfillment.delivered_at) {
      events.push({
        status: "delivered",
        label: "Order delivered",
        occurred_at: toIsoString(fulfillment.delivered_at),
      })
    }
  }

  const provider = providerFromFulfillment(firstFulfillment.provider_id)
  const delivered = fulfillments.some((fulfillment: any) => fulfillment.delivered_at)
  const shipped = fulfillments.some((fulfillment: any) => fulfillment.shipped_at)

  return {
    order_id: order.id,
    display_id: order.display_id,
    provider,
    status: delivered ? "delivered" : shipped || labels.length ? "shipped" : "unknown",
    labels,
    events,
    raw: {
      fulfillment_count: fulfillments.length,
    },
  }
}

/**
 * GET /store/orders/:id/tracking?email=customer@example.com
 *
 * Storefront-safe tracking projection. The email check avoids exposing tracking
 * data by order ID alone while still supporting guest checkout tracking.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const orderId = (req.params as Record<string, string>).id
  const email = req.query.email ? String(req.query.email).toLowerCase() : ""

  if (!email) {
    return res.status(401).json({
      message: "Order email is required to view tracking.",
    })
  }

  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)

  const {
    data: [order],
  } = await query.graph({
    entity: "order",
    fields: [
      "id",
      "display_id",
      "email",
      "fulfillments.id",
      "fulfillments.provider_id",
      "fulfillments.created_at",
      "fulfillments.shipped_at",
      "fulfillments.delivered_at",
      "fulfillments.labels.tracking_number",
      "fulfillments.labels.tracking_url",
      "fulfillments.labels.label_url",
    ],
    filters: {
      id: orderId,
    },
  })

  if (!order) {
    return res.status(404).json({
      message: "Order not found.",
    })
  }

  if (String(order.email ?? "").toLowerCase() !== email) {
    return res.status(403).json({
      message: "Order email does not match.",
    })
  }

  return res.json({
    tracking: buildTracking(order),
  })
}

