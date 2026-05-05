import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { transformProduct } from "../../../../modules/meilisearch/transformer"

const PRODUCT_FIELDS = [
  "*",
  "categories.*",
  "options.*",
  "variants.*",
  "variants.options.*",
  "tags.*",
  "collection.*",
]

const BATCH_SIZE = 100

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  let meilisearchService: any
  try {
    meilisearchService = req.scope.resolve("meilisearch")
  } catch {
    res.status(503).json({ message: "Meilisearch module is not configured" })
    return
  }

  const healthy = await meilisearchService.getHealth()
  if (!healthy) {
    res.status(503).json({ message: "Meilisearch is not reachable" })
    return
  }

  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)

  try {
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
      `[meilisearch-reindex] Admin triggered full reindex: ${allDocs.length} products`
    )

    res.json({
      message: `Successfully reindexed ${allDocs.length} products`,
      count: allDocs.length,
    })
  } catch (error: any) {
    logger.error(`[meilisearch-reindex] Admin reindex failed: ${error.message}`)
    res.status(500).json({
      message: "Reindex failed",
      error: error.message,
    })
  }
}
