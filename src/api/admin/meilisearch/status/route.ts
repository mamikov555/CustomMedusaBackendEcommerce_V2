import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  let meilisearchService: any
  try {
    meilisearchService = req.scope.resolve("meilisearch")
  } catch {
    return res.status(503).json({ available: false })
  }

  try {
    const healthy = await meilisearchService.getHealth()
    const documentCount = await meilisearchService.getDocumentCount()

    res.json({
      available: true,
      healthy,
      documentCount: documentCount >= 0 ? documentCount : 0,
    })
  } catch (error: any) {
    res.status(500).json({
      available: true,
      healthy: false,
      documentCount: 0,
      error: error.message,
    })
  }
}
