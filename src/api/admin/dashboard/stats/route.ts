import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)

  const today = new Date()
  today.setUTCHours(0, 0, 0, 0)
  const todayISO = today.toISOString()

  try {
    const { data: ordersToday } = await query.graph({
      entity: "order",
      fields: ["id", "total", "currency_code"],
      filters: { created_at: { $gte: todayISO } },
      pagination: { skip: 0, take: 5000 },
    })

    const orders_today = ordersToday.length
    const revenue_today = ordersToday.reduce(
      (sum: number, o: any) => sum + (Number(o.total) || 0),
      0
    )
    const currency_code =
      (ordersToday[0] as any)?.currency_code || "eur"

    let pending_fulfillments = 0
    try {
      const { data: ordersWithFulfillment } = await query.graph({
        entity: "order",
        fields: ["id", "fulfillment_status"],
        pagination: { skip: 0, take: 5000 },
      })
      pending_fulfillments = (ordersWithFulfillment as { fulfillment_status?: string }[]).filter(
        (o) => o.fulfillment_status === "not_fulfilled"
      ).length
    } catch (err: any) {
      logger.warn(
        `[dashboard-stats] Could not query pending fulfillments: ${err.message}`
      )
    }

    let low_stock_count = 0
    try {
      const { data: lowStockLevels } = await query.graph({
        entity: "inventory_level",
        fields: ["id"],
        filters: { stocked_quantity: { $lte: 5 } },
        pagination: { skip: 0, take: 5000 },
      })
      low_stock_count = lowStockLevels.length
    } catch (err: any) {
      logger.warn(
        `[dashboard-stats] Could not query low stock: ${err.message}`
      )
    }

    res.json({
      orders_today,
      revenue_today,
      currency_code,
      pending_fulfillments,
      low_stock_count,
    })
  } catch (error: any) {
    logger.error(`[dashboard-stats] Failed: ${error.message}`)
    res.status(500).json({
      message: "Failed to fetch dashboard stats",
      error: error.message,
    })
  }
}
