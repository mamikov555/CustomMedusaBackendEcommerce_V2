import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { transformProduct } from "../modules/meilisearch/transformer"

const PRODUCT_FIELDS = [
  "*",
  "categories.*",
  "images.*",
  "options.*",
  "variants.*",
  "variants.options.*",
  "tags.*",
  "collection.*",
  "type.*",
]

export default async function meilisearchProductSyncHandler({
  event,
  container,
}: SubscriberArgs<{ id: string }>) {
  // Guard: skip if Meilisearch module is not registered
  let meilisearchService: any
  try {
    meilisearchService = container.resolve("meilisearch")
  } catch {
    return
  }

  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)

  try {
    const {
      data: [product],
    } = await query.graph({
      entity: "product",
      fields: PRODUCT_FIELDS,
      filters: { id: event.data.id },
    })

    if (!product) {
      logger.warn(
        `[meilisearch-sync] Product ${event.data.id} not found, skipping`
      )
      return
    }

    // Remove unpublished products from the index
    if ((product as any).status !== "published") {
      await meilisearchService.deleteProducts([event.data.id])
      logger.info(
        `[meilisearch-sync] Removed unpublished product ${event.data.id}`
      )
      return
    }

    const doc = transformProduct(product as Record<string, any>)
    await meilisearchService.indexProducts([doc])
    logger.info(`[meilisearch-sync] Indexed product ${event.data.id}`)
  } catch (error: any) {
    // Never throw — sync failures must not block product CRUD
    logger.error(
      `[meilisearch-sync] Failed to sync product ${event.data.id}: ${error.message}`
    )
  }
}

export const config: SubscriberConfig = {
  event: ["product.created", "product.updated"],
}
