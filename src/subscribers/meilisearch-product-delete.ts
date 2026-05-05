import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

export default async function meilisearchProductDeleteHandler({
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

  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)

  try {
    await meilisearchService.deleteProducts([event.data.id])
    logger.info(
      `[meilisearch-sync] Deleted product ${event.data.id} from index`
    )
  } catch (error: any) {
    logger.error(
      `[meilisearch-sync] Failed to delete product ${event.data.id}: ${error.message}`
    )
  }
}

export const config: SubscriberConfig = {
  event: "product.deleted",
}
