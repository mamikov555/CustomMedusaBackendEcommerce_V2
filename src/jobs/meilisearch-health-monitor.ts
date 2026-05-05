import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { transformProduct } from "../modules/meilisearch/transformer"

const DRIFT_THRESHOLD = 0.1
const BATCH_SIZE = 100

const PRODUCT_FIELDS = [
  "*",
  "categories.*",
  "images.*",
  "options.*",
  "variants.*",
  "variants.options.*",
  "tags.*",
  "collection.*",
]

export default async function meilisearchHealthMonitor(
  container: MedusaContainer
) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)

  let meilisearchService: any
  try {
    meilisearchService = container.resolve("meilisearch")
  } catch {
    return
  }

  const healthy = await meilisearchService.getHealth()
  if (!healthy) {
    logger.warn("[meilisearch-health] Meilisearch is unreachable")
    return
  }

  const indexCount: number = await meilisearchService.getDocumentCount()
  if (indexCount < 0) {
    logger.warn("[meilisearch-health] Could not retrieve index stats")
    return
  }

  const productService = container.resolve(Modules.PRODUCT) as any
  const [, dbCount]: [unknown, number] =
    await productService.listAndCountProducts(
      { status: "published" },
      { select: ["id"], take: 1 }
    )

  logger.info(
    `[meilisearch-health] Index: ${indexCount} docs, DB: ${dbCount} published products`
  )

  if (dbCount === 0 && indexCount === 0) return

  const maxCount = Math.max(dbCount, indexCount)
  const drift = Math.abs(dbCount - indexCount) / maxCount

  if (drift <= DRIFT_THRESHOLD) return

  logger.warn(
    `[meilisearch-health] Drift ${(drift * 100).toFixed(1)}% exceeds ${DRIFT_THRESHOLD * 100}% threshold, triggering reindex`
  )

  const query = container.resolve(ContainerRegistrationKeys.QUERY)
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
  }

  await meilisearchService.fullReindex(allDocs)
  logger.info(
    `[meilisearch-health] Reindex complete — ${allDocs.length} products indexed`
  )
}

export const config = {
  name: "meilisearch-health-monitor",
  schedule: "*/30 * * * *",
}
