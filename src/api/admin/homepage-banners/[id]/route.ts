import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { IPromotionModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import {
  normalizeHomepageBannerInput,
  toAdminBanner,
  type HomepageBannerDTO,
  type HomepageBannerInput,
  type PromotionLike,
} from "../../../../lib/homepage-banners"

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
  const bannerService = req.scope.resolve("homepageBanner")
  const promotionService: IPromotionModuleService = req.scope.resolve(
    Modules.PROMOTION
  )
  const { id } = req.params

  try {
    const banner = (await bannerService.retrieveHomepageBanner(
      id
    )) as HomepageBannerDTO
    const promotion = await retrievePromotionOrThrow(
      promotionService,
      banner.promotion_id
    )
    res.json({ banner: toAdminBanner(banner, promotion) })
  } catch {
    res.status(404).json({ message: "Homepage banner not found" })
  }
}

export async function PUT(
  req: MedusaRequest<HomepageBannerInput>,
  res: MedusaResponse
) {
  const bannerService = req.scope.resolve("homepageBanner")
  const promotionService: IPromotionModuleService = req.scope.resolve(
    Modules.PROMOTION
  )
  const { id } = req.params

  try {
    const input = normalizeHomepageBannerInput(req.body)
    const promotion = await retrievePromotionOrThrow(
      promotionService,
      input.promotion_id
    )
    const existing = (await bannerService.listHomepageBanners({
      promotion_id: input.promotion_id,
    })) as HomepageBannerDTO[]
    const duplicate = existing.find((banner) => banner.id !== id)

    if (duplicate) {
      return res.status(409).json({
        message: "This promotion already has a homepage banner",
      })
    }

    const [banner] = await bannerService.updateHomepageBanners([
      {
        id,
        ...input,
      },
    ])

    res.json({ banner: toAdminBanner(banner, promotion) })
  } catch (error: any) {
    res.status(400).json({
      message: error.message || "Could not update homepage banner",
    })
  }
}

export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  const bannerService = req.scope.resolve("homepageBanner")
  const { id } = req.params

  await bannerService.deleteHomepageBanners([id])

  res.json({
    id,
    object: "homepage_banner",
    deleted: true,
  })
}
