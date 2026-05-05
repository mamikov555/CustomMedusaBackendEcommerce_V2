export const DELIVERY_PROVIDERS = ["manual", "econt", "speedy"] as const

export type DeliveryProviderId = (typeof DELIVERY_PROVIDERS)[number]

export type DeliveryServiceType = "address" | "office" | "manual"

export type DeliveryOffice = {
  id: string
  provider: DeliveryProviderId
  name: string
  city: string
  country_code?: string
  address?: string
  phone?: string
  latitude?: number
  longitude?: number
  raw?: Record<string, unknown>
}

export type DeliveryOfficeQuery = {
  provider: DeliveryProviderId
  city?: string
  country_code?: string
  q?: string
}

export type DeliveryQuoteInput = {
  provider: DeliveryProviderId
  service_type?: DeliveryServiceType
  cart_id?: string
  region_id?: string
  currency_code?: string
  to_country_code?: string
  to_postal_code?: string
  to_city?: string
  office_id?: string
  weight_grams?: number
  subtotal?: number
}

export type DeliveryQuote = {
  provider: DeliveryProviderId
  service_type: DeliveryServiceType
  available: boolean
  amount: number | null
  currency_code?: string
  estimated_days?: {
    min?: number
    max?: number
  }
  messages: string[]
  raw?: Record<string, unknown>
}

export type DeliveryTrackingEvent = {
  status: string
  label: string
  description?: string
  occurred_at?: string
  location?: string
}

export type DeliveryTrackingLabel = {
  tracking_number?: string
  tracking_url?: string
  label_url?: string
}

export type DeliveryTracking = {
  order_id: string
  display_id?: number
  provider: DeliveryProviderId | string
  status: "not_shipped" | "shipped" | "delivered" | "unknown"
  labels: DeliveryTrackingLabel[]
  events: DeliveryTrackingEvent[]
  raw?: Record<string, unknown>
}

export function isDeliveryProvider(value: unknown): value is DeliveryProviderId {
  return DELIVERY_PROVIDERS.includes(value as DeliveryProviderId)
}

export function normalizeDeliveryProvider(
  value: unknown,
  fallback: DeliveryProviderId = "manual"
): DeliveryProviderId {
  return isDeliveryProvider(value) ? value : fallback
}

export function buildUnavailableQuote(
  input: DeliveryQuoteInput,
  message: string
): DeliveryQuote {
  return {
    provider: input.provider,
    service_type: input.service_type ?? "address",
    available: false,
    amount: null,
    currency_code: input.currency_code,
    messages: [message],
  }
}

export function createEmptyTracking(
  order_id: string,
  provider: DeliveryProviderId | string = "manual",
  display_id?: number
): DeliveryTracking {
  return {
    order_id,
    display_id,
    provider,
    status: "not_shipped",
    labels: [],
    events: [
      {
        status: "not_shipped",
        label: "Not shipped yet",
      },
    ],
  }
}

