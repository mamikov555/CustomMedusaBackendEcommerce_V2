import type { MedusaContainer } from "@medusajs/framework/types"
import type { INotificationModuleService } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

const BATCH_SIZE = 200

export default async function lowStockAlert(container: MedusaContainer) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const inventoryService = container.resolve(Modules.INVENTORY) as any
  const notificationService: INotificationModuleService = container.resolve(
    Modules.NOTIFICATION
  )

  const THRESHOLD = parseInt(process.env.LOW_STOCK_THRESHOLD || "10", 10)

  let offset = 0
  const lowStockItems: Array<{
    inventory_item_id: string
    location_id: string
    stocked_quantity: number
  }> = []

  while (true) {
    const levels = await inventoryService.listInventoryLevels(
      { stocked_quantity: { $lte: THRESHOLD } },
      {
        select: ["id", "inventory_item_id", "location_id", "stocked_quantity"],
        take: BATCH_SIZE,
        skip: offset,
      }
    )

    if (!levels.length) break

    for (const level of levels) {
      lowStockItems.push({
        inventory_item_id: level.inventory_item_id,
        location_id: level.location_id,
        stocked_quantity: level.stocked_quantity,
      })
    }

    offset += levels.length
    if (levels.length < BATCH_SIZE) break
  }

  if (!lowStockItems.length) {
    logger.info(
      `[low-stock-alert] No items below threshold of ${THRESHOLD}`
    )
    return
  }

  const itemIds = [...new Set(lowStockItems.map((i) => i.inventory_item_id))]
  let itemMap = new Map<string, { sku: string | null; title: string | null }>()

  try {
    const items = await inventoryService.listInventoryItems(
      { id: itemIds },
      { select: ["id", "sku", "title"], take: itemIds.length }
    )
    for (const item of items) {
      itemMap.set(item.id, { sku: item.sku ?? null, title: item.title ?? null })
    }
  } catch {
    // Proceed without enrichment if lookup fails
  }

  const lines = lowStockItems.map((l) => {
    const item = itemMap.get(l.inventory_item_id)
    const label = item?.sku || item?.title || l.inventory_item_id
    return `- ${label}: ${l.stocked_quantity} in stock (location: ${l.location_id})`
  })

  const description = [
    `${lowStockItems.length} inventory level(s) at or below ${THRESHOLD} units:`,
    "",
    ...lines.slice(0, 50),
    ...(lines.length > 50
      ? [`\n... and ${lines.length - 50} more`]
      : []),
  ].join("\n")

  await notificationService.createNotifications({
    to: "admin",
    channel: "feed",
    template: "low-stock-alert",
    content: {
      subject: `Low Stock Alert: ${lowStockItems.length} item(s) below ${THRESHOLD}`,
      text: description,
    },
  })

  logger.info(
    `[low-stock-alert] ${lowStockItems.length} items below threshold of ${THRESHOLD} — notification sent`
  )
}

export const config = {
  name: "low-stock-alert",
  schedule: "0 8 * * *",
}
