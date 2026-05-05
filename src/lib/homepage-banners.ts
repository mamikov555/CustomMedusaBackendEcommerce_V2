export type HomepageBannerDTO = {
  id: string
  promotion_id: string
  image_url: string
  mobile_image_url?: string | null
  alt?: string | null
  href?: string | null
  position?: number | null
  enabled?: boolean
  created_at?: Date | string
  updated_at?: Date | string
}

export type HomepageBannerInput = {
  promotion_id?: unknown
  image_url?: unknown
  mobile_image_url?: unknown
  alt?: unknown
  href?: unknown
  position?: unknown
  enabled?: unknown
}

export type PromotionApplicationMethod = {
  type?: string
  target_type?: string
  value?: number
  raw_value?: {
    value?: string | number
  }
  currency_code?: string | null
}

export type PromotionLike = {
  id: string
  code?: string
  type?: string
  status?: string
  is_automatic?: boolean
  limit?: number | null
  used?: number
  application_method?: PromotionApplicationMethod
  campaign_id?: string | null
  campaign?: {
    id?: string
    name?: string
    description?: string | null
    campaign_identifier?: string
    starts_at?: Date | string | null
    ends_at?: Date | string | null
    budget?: {
      limit?: number | null
      used?: number
      type?: string
      currency_code?: string | null
    } | null
  } | null
}

export function parsePositiveInteger(
  value: unknown,
  fallback: number,
  max: number
) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 1) {
    return fallback
  }

  return Math.min(Math.floor(parsed), max)
}

export function nullableString(value: unknown) {
  if (typeof value !== "string") {
    return null
  }

  const trimmed = value.trim()
  return trimmed.length ? trimmed : null
}

function parseOptionalBoolean(value: unknown, fallback: boolean) {
  if (value === undefined || value === null) {
    return fallback
  }

  if (typeof value === "boolean") {
    return value
  }

  if (typeof value === "string") {
    return value !== "false"
  }

  return Boolean(value)
}

export function isWithinBannerWindow(
  promotion: PromotionLike,
  now = new Date()
) {
  const startsAt = promotion.campaign?.starts_at
    ? new Date(promotion.campaign.starts_at)
    : undefined
  const endsAt = promotion.campaign?.ends_at
    ? new Date(promotion.campaign.ends_at)
    : undefined

  if (startsAt && !Number.isNaN(startsAt.getTime()) && startsAt > now) {
    return false
  }

  if (endsAt && !Number.isNaN(endsAt.getTime()) && endsAt < now) {
    return false
  }

  return true
}

export function hasUsageRemaining(promotion: PromotionLike) {
  if (promotion.limit == null) {
    return true
  }

  return (promotion.used ?? 0) < promotion.limit
}

export function isActivePromotion(promotion?: PromotionLike | null) {
  return Boolean(
    promotion &&
      promotion.status === "active" &&
      hasUsageRemaining(promotion) &&
      isWithinBannerWindow(promotion)
  )
}

export function applicationMethodValue(
  applicationMethod?: PromotionApplicationMethod
) {
  if (applicationMethod?.value != null) {
    return Number(applicationMethod.value)
  }

  if (applicationMethod?.raw_value?.value != null) {
    return Number(applicationMethod.raw_value.value)
  }

  return undefined
}

export function discountLabel(applicationMethod?: PromotionApplicationMethod) {
  const value = applicationMethodValue(applicationMethod)
  if (!applicationMethod?.type || value == null || Number.isNaN(value)) {
    return undefined
  }

  if (applicationMethod.type === "percentage") {
    return `${value}% off`
  }

  if (applicationMethod.type === "fixed") {
    return `${value} off`
  }

  return undefined
}

export function promotionTitle(promotion: PromotionLike) {
  return promotion.campaign?.name ?? promotion.code ?? "Promotion"
}

export function defaultBannerHref(promotion: PromotionLike) {
  const query = promotion.campaign?.campaign_identifier ?? promotion.code
  return query ? `/search?q=${encodeURIComponent(query)}` : undefined
}

export function toStorefrontBanner(
  banner: HomepageBannerDTO,
  promotion: PromotionLike
) {
  return {
    id: banner.id,
    promotion_id: promotion.id,
    campaign_id: promotion.campaign_id ?? promotion.campaign?.id ?? undefined,
    code: promotion.code,
    title: promotionTitle(promotion),
    description: promotion.campaign?.description ?? undefined,
    badge_label: discountLabel(promotion.application_method) ?? promotion.code,
    image_url: banner.image_url,
    mobile_image_url: banner.mobile_image_url ?? undefined,
    alt: banner.alt ?? promotionTitle(promotion),
    href: banner.href ?? defaultBannerHref(promotion),
    position: banner.position ?? 0,
    starts_at: promotion.campaign?.starts_at
      ? new Date(promotion.campaign.starts_at).toISOString()
      : undefined,
    ends_at: promotion.campaign?.ends_at
      ? new Date(promotion.campaign.ends_at).toISOString()
      : undefined,
    application_method: promotion.application_method
      ? {
          type: promotion.application_method.type,
          target_type: promotion.application_method.target_type,
          value: applicationMethodValue(promotion.application_method),
          currency_code: promotion.application_method.currency_code,
        }
      : undefined,
  }
}

export function normalizeHomepageBannerInput(input: HomepageBannerInput) {
  const promotionId = nullableString(input.promotion_id)
  const imageUrl = nullableString(input.image_url)

  if (!promotionId) {
    throw new Error("promotion_id is required")
  }

  if (!imageUrl) {
    throw new Error("image_url is required")
  }

  const position =
    input.position === undefined || input.position === null || input.position === ""
      ? 0
      : Number(input.position)

  if (!Number.isFinite(position)) {
    throw new Error("position must be a number")
  }

  return {
    promotion_id: promotionId,
    image_url: imageUrl,
    mobile_image_url: nullableString(input.mobile_image_url),
    alt: nullableString(input.alt),
    href: nullableString(input.href),
    position: Math.floor(position),
    enabled: parseOptionalBoolean(input.enabled, true),
  }
}

export function toAdminPromotionOption(
  promotion: PromotionLike,
  banner?: HomepageBannerDTO
) {
  return {
    id: promotion.id,
    code: promotion.code,
    type: promotion.type,
    status: promotion.status,
    is_automatic: Boolean(promotion.is_automatic),
    limit: promotion.limit ?? null,
    used: promotion.used ?? 0,
    title: promotionTitle(promotion),
    description: promotion.campaign?.description ?? null,
    badge_label: discountLabel(promotion.application_method) ?? promotion.code,
    campaign_id: promotion.campaign_id ?? promotion.campaign?.id ?? null,
    campaign: promotion.campaign
      ? {
          id: promotion.campaign.id,
          name: promotion.campaign.name,
          description: promotion.campaign.description ?? null,
          campaign_identifier: promotion.campaign.campaign_identifier,
          starts_at: promotion.campaign.starts_at
            ? new Date(promotion.campaign.starts_at).toISOString()
            : null,
          ends_at: promotion.campaign.ends_at
            ? new Date(promotion.campaign.ends_at).toISOString()
            : null,
          budget: promotion.campaign.budget ?? null,
        }
      : null,
    application_method: promotion.application_method
      ? {
          type: promotion.application_method.type,
          target_type: promotion.application_method.target_type,
          value: applicationMethodValue(promotion.application_method),
          currency_code: promotion.application_method.currency_code,
        }
      : null,
    has_banner: Boolean(banner),
    banner_id: banner?.id ?? null,
  }
}

export function toAdminBanner(
  banner: HomepageBannerDTO,
  promotion?: PromotionLike
) {
  return {
    ...banner,
    promotion: promotion ? toAdminPromotionOption(promotion, banner) : null,
  }
}
