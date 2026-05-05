import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { IPromotionModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import {
  parsePositiveInteger,
  toAdminPromotionOption,
  type HomepageBannerDTO,
  type PromotionLike,
} from "../../../../lib/homepage-banners"

const promotionRelations = ["campaign", "campaign.budget", "application_method"]

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const limit = parsePositiveInteger(req.query.limit, 100, 200)
  const offset = Math.max(Number(req.query.offset ?? 0) || 0, 0)
  const bannerService = req.scope.resolve("homepageBanner")
  const promotionService: IPromotionModuleService = req.scope.resolve(
    Modules.PROMOTION
  )

  const [promotions, count] = (await promotionService.listAndCountPromotions(
    { status: ["active"] },
    {
      relations: promotionRelations,
      take: limit,
      skip: offset,
      order: { created_at: "DESC" },
    }
  )) as [PromotionLike[], number]

  const banners = (await bannerService.listHomepageBanners(
    {},
    { take: 1000 }
  )) as HomepageBannerDTO[]
  const bannerByPromotion = new Map(
    banners.map((banner) => [banner.promotion_id, banner])
  )

  res.json({
    promotions: promotions.map((promotion) =>
      toAdminPromotionOption(promotion, bannerByPromotion.get(promotion.id))
    ),
    count,
    limit,
    offset,
  })
}
