import type { ExecArgs } from "@medusajs/framework/types"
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

const BATCH_SIZE = 100

export default async function reindexMeilisearch({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)

  let meilisearchService: any
  try {
    meilisearchService = container.resolve("meilisearch")
  } catch {
    logger.warn("[meilisearch-reindex] Meilisearch module not registered, skipping")
    return
  }

  const healthy = await meilisearchService.getHealth()
  if (!healthy) {
    logger.warn("[meilisearch-reindex] Meilisearch is not reachable, skipping")
    return
  }

  const query = container.resolve(ContainerRegistrationKeys.QUERY)

  logger.info("[meilisearch-reindex] Starting full reindex...")

  let offset = 0
  const allDocs: any[] = []

  while (true) {
    const { data: products } = await query.graph({
      entity: "product",
      fields: PRODUCT_FIELDS,
      filters: { status: "published" },
      pagination: { take: BATCH_SIZE, skip: offset },
    })

    if (!products.length) break

    for (const product of products) {
      allDocs.push(transformProduct(product as Record<string, any>))
    }

    offset += BATCH_SIZE
    logger.info(`[meilisearch-reindex] Fetched ${offset} products...`)
  }

  if (!allDocs.length) {
    logger.info("[meilisearch-reindex] No published products found, creating empty index")
    await meilisearchService.fullReindex([])
    return
  }

  await meilisearchService.fullReindex(allDocs)
  logger.info(`[meilisearch-reindex] Done — indexed ${allDocs.length} products`)
}
