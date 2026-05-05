import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { IPromotionModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

type PromotionApplicationMethod = {
  type?: string
  target_type?: string
  value?: number
  currency_code?: string
}

type PromotionLike = {
  id: string
  code?: string
  type?: string
  status?: string
  is_automatic?: boolean
  limit?: number | null
  used?: number
  application_method?: PromotionApplicationMethod
  campaign?: {
    name?: string
    description?: string
    starts_at?: Date | string
    ends_at?: Date | string
  }
}

function parsePositiveInteger(value: unknown, fallback: number, max: number) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 1) {
    return fallback
  }

  return Math.min(Math.floor(parsed), max)
}

function isWithinCampaignWindow(promotion: PromotionLike, now = new Date()) {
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

function hasUsageRemaining(promotion: PromotionLike) {
  if (promotion.limit == null) {
    return true
  }

  return (promotion.used ?? 0) < promotion.limit
}

function discountLabel(applicationMethod?: PromotionApplicationMethod) {
  if (!applicationMethod?.type || applicationMethod.value == null) {
    return undefined
  }

  if (applicationMethod.type === "percentage") {
    return `${applicationMethod.value}% off`
  }

  if (applicationMethod.type === "fixed") {
    return `${applicationMethod.value} off`
  }

  return undefined
}

function toStorefrontPromotion(promotion: PromotionLike) {
  const applicationMethod = promotion.application_method

  return {
    id: promotion.id,
    code: promotion.code,
    title: promotion.campaign?.name ?? promotion.code ?? "Promotion",
    description: promotion.campaign?.description,
    badge_label: discountLabel(applicationMethod) ?? promotion.code,
    type: promotion.type,
    is_automatic: Boolean(promotion.is_automatic),
    starts_at: promotion.campaign?.starts_at
      ? new Date(promotion.campaign.starts_at).toISOString()
      : undefined,
    ends_at: promotion.campaign?.ends_at
      ? new Date(promotion.campaign.ends_at).toISOString()
      : undefined,
    application_method: applicationMethod
      ? {
          type: applicationMethod.type,
          target_type: applicationMethod.target_type,
          value: applicationMethod.value,
          currency_code: applicationMethod.currency_code,
        }
      : undefined,
  }
}

/**
 * Storefront-safe list of active promotions for merchandising UI.
 *
 * Cart application still uses Medusa core promotion endpoints. This route only
 * returns public display data for banners, badges, and current-offer sections.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const limit = parsePositiveInteger(req.query.limit, 20, 100)
  const offset = Math.max(Number(req.query.offset ?? 0) || 0, 0)
  const automaticOnly = req.query.automatic_only === "true"

  try {
    const promotionService: IPromotionModuleService = req.scope.resolve(
      Modules.PROMOTION
    )

    const promotions = (await promotionService.listPromotions(
      {
        status: ["active"],
        ...(automaticOnly ? { is_automatic: true } : {}),
      },
      {
        relations: ["campaign", "application_method"],
        take: limit + offset,
        skip: 0,
      }
    )) as PromotionLike[]

    const active = promotions
      .filter(hasUsageRemaining)
      .filter((promotion) => isWithinCampaignWindow(promotion))

    return res.json({
      promotions: active.slice(offset, offset + limit).map(toStorefrontPromotion),
      count: active.length,
      limit,
      offset,
    })
  } catch (error: any) {
    return res.status(503).json({
      message: "Promotions are not available",
      error: error.message,
    })
  }
}

