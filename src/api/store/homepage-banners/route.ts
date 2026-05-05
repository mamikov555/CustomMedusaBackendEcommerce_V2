import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { IPromotionModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import {
  isActivePromotion,
  parsePositiveInteger,
  toStorefrontBanner,
  type HomepageBannerDTO,
  type PromotionLike,
} from "../../../lib/homepage-banners"

const promotionRelations = ["campaign", "campaign.budget", "application_method"]

/**
 * GET /store/homepage-banners
 * Returns active promotion-backed merchandising banners for the storefront.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const limit = parsePositiveInteger(req.query.limit, 20, 100)
  const offset = Math.max(Number(req.query.offset ?? 0) || 0, 0)
  const bannerService = req.scope.resolve("homepageBanner")
  const promotionService: IPromotionModuleService = req.scope.resolve(
    Modules.PROMOTION
  )

  const banners = (await bannerService.listHomepageBanners(
    { enabled: true },
    {
      take: 100,
      skip: 0,
      order: { position: "ASC", created_at: "DESC" },
    }
  )) as HomepageBannerDTO[]

  const promotionIds = banners.map((banner) => banner.promotion_id)
  const promotions = promotionIds.length
    ? ((await promotionService.listPromotions(
        { id: promotionIds, status: ["active"] },
        { relations: promotionRelations, take: promotionIds.length }
      )) as PromotionLike[])
    : []
  const promotionMap = new Map(
    promotions.map((promotion) => [promotion.id, promotion])
  )

  const active = banners
    .map((banner) => ({
      banner,
      promotion: promotionMap.get(banner.promotion_id),
    }))
    .filter(({ promotion }) => isActivePromotion(promotion))
    .sort((a, b) => {
      const positionDiff =
        (a.banner.position ?? 0) - (b.banner.position ?? 0)
      if (positionDiff !== 0) {
        return positionDiff
      }

      return String(b.banner.created_at ?? "").localeCompare(
        String(a.banner.created_at ?? "")
      )
    })

  res.json({
    banners: active
      .slice(offset, offset + limit)
      .map(({ banner, promotion }) =>
        toStorefrontBanner(banner, promotion as PromotionLike)
      ),
    count: active.length,
    limit,
    offset,
  })
}
