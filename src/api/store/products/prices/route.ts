import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import {
  ContainerRegistrationKeys,
  QueryContext,
} from "@medusajs/framework/utils"

/**
 * Lightweight pricing endpoint — takes product IDs + region_id and returns
 * only the lowest variant price per product.  Designed to be called after
 * the FE gets search results directly from Meilisearch.
 *
 * POST /store/products/prices
 * Body: { ids: string[], region_id?: string, currency_code?: string }
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    const { ids, region_id, currency_code } = req.body as {
      ids?: string[]
      region_id?: string
      currency_code?: string
    }

    if (!Array.isArray(ids) || !ids.length) {
      return res.json({ prices: {} })
    }

    // Cap at 100 to prevent abuse
    const productIds = ids.slice(0, 100)

    const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)

    // Resolve region → currency_code (pricing engine requires it)
    let resolvedCurrency = currency_code
    if (!resolvedCurrency && region_id) {
      try {
        const {
          data: [region],
        } = await query.graph({
          entity: "region",
          fields: ["id", "currency_code"],
          filters: { id: region_id },
        })
        resolvedCurrency = region?.currency_code
      } catch {
        // Invalid region — continue without pricing
      }
    }

    if (!resolvedCurrency) {
      // Can't calculate prices without a currency
      const prices: Record<string, null> = {}
      for (const id of productIds) prices[id] = null
      return res.json({ prices })
    }

    const { data: products } = await query.graph({
      entity: "product",
      fields: [
        "id",
        "variants.id",
        "variants.calculated_price.calculated_amount",
        "variants.calculated_price.original_amount",
        "variants.calculated_price.currency_code",
      ],
      filters: { id: productIds },
      context: {
        variants: {
          calculated_price: QueryContext({
            region_id,
            currency_code: resolvedCurrency,
          }),
        },
      },
    })

    // Build a map: product_id → lowest price
    const prices: Record<
      string,
      {
        calculated_amount: number
        original_amount: number
        currency_code: string
      } | null
    > = {}

    for (const product of products) {
      let lowest: any = null
      for (const variant of (product as any).variants ?? []) {
        const cp = variant.calculated_price
        if (cp?.calculated_amount != null) {
          if (!lowest || cp.calculated_amount < lowest.calculated_amount) {
            lowest = {
              calculated_amount: cp.calculated_amount,
              original_amount: cp.original_amount ?? cp.calculated_amount,
              currency_code: cp.currency_code ?? resolvedCurrency ?? "",
            }
          }
        }
      }
      prices[product.id] = lowest
    }

    return res.json({ prices })
  } catch (error: any) {
    console.error("[products/prices]", error)
    return res.status(500).json({
      message: "Failed to fetch prices",
      error: error.message,
    })
  }
}
