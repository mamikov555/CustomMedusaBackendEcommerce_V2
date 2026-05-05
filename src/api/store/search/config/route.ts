import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

/**
 * Returns the Meilisearch connection details the FE needs to query directly.
 *
 * GET /store/search/config
 * → { host, apiKey, indexName }
 *
 * The apiKey is a search-only key — it can only perform searches on the
 * products index.  Safe to expose to the browser.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  let meilisearchService: any
  try {
    meilisearchService = req.scope.resolve("meilisearch")
  } catch {
    return res.status(503).json({
      message: "Search is not available",
    })
  }

  try {
    const config = await meilisearchService.getOrCreateSearchKey()
    return res.json(config)
  } catch (error: any) {
    return res.status(503).json({
      message: `Search configuration unavailable: ${error.message}`,
    })
  }
}
