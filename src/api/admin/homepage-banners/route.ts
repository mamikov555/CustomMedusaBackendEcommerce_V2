import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { IPromotionModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import {
  normalizeHomepageBannerInput,
  parsePositiveInteger,
  toAdminBanner,
  type HomepageBannerDTO,
  type HomepageBannerInput,
  type PromotionLike,
} from "../../../lib/homepage-banners"

const promotionRelations = ["campaign", "campaign.budget", "application_method"]

async function retrievePromotionOrThrow(
  promotionService: IPromotionModuleService,
  promotionId: string
) {
  try {
    return (await promotionService.retrievePromotion(promotionId, {
      relations: promotionRelations,
    })) as PromotionLike
  } catch {
    throw new Error("Selected promotion was not found")
  }
}

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const limit = parsePositiveInteger(req.query.limit, 50, 100)
  const offset = Math.max(Number(req.query.offset ?? 0) || 0, 0)
  const bannerService = req.scope.resolve("homepageBanner")
  const promotionService: IPromotionModuleService = req.scope.resolve(
    Modules.PROMOTION
  )

  const [banners, count] = (await bannerService.listAndCountHomepageBanners(
    {},
    {
      skip: offset,
      take: limit,
      order: { position: "ASC", created_at: "DESC" },
    }
  )) as [HomepageBannerDTO[], number]

  const promotionIds = banners.map((banner) => banner.promotion_id)
  const promotions = promotionIds.length
    ? ((await promotionService.listPromotions(
        { id: promotionIds },
        { relations: promotionRelations, take: promotionIds.length }
      )) as PromotionLike[])
    : []
  const promotionMap = new Map(
    promotions.map((promotion) => [promotion.id, promotion])
  )

  res.json({
    banners: banners.map((banner) =>
      toAdminBanner(banner, promotionMap.get(banner.promotion_id))
    ),
    count,
    limit,
    offset,
  })
}

export async function POST(
  req: MedusaRequest<HomepageBannerInput>,
  res: MedusaResponse
) {
  const bannerService = req.scope.resolve("homepageBanner")
  const promotionService: IPromotionModuleService = req.scope.resolve(
    Modules.PROMOTION
  )

  try {
    const input = normalizeHomepageBannerInput(req.body)
    const promotion = await retrievePromotionOrThrow(
      promotionService,
      input.promotion_id
    )
    const existing = (await bannerService.listHomepageBanners({
      promotion_id: input.promotion_id,
    })) as HomepageBannerDTO[]

    if (existing.length > 0) {
      return res.status(409).json({
        message: "This promotion already has a homepage banner",
      })
    }

    const [banner] = await bannerService.createHomepageBanners([
      input,
    ])

    res.status(201).json({ banner: toAdminBanner(banner, promotion) })
  } catch (error: any) {
    res.status(400).json({
      message: error.message || "Could not create homepage banner",
    })
  }
}
