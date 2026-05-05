import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

const BATCH_SIZE = 100
const DAYS_THRESHOLD = 7

export default async function abandonedCartCleanup(
  container: MedusaContainer
) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const cartService = container.resolve(Modules.CART)

  const cutoffDate = new Date()
  cutoffDate.setDate(cutoffDate.getDate() - DAYS_THRESHOLD)

  const idsToDelete: string[] = []
  let offset = 0

  while (true) {
    const carts = await cartService.listCarts(
      { created_at: { $lt: cutoffDate.toISOString() } },
      { take: BATCH_SIZE, skip: offset, select: ["id", "completed_at"] }
    )

    if (!carts.length) break

    for (const cart of carts) {
      if (!cart.completed_at) {
        idsToDelete.push(cart.id)
      }
    }

    offset += carts.length
    if (carts.length < BATCH_SIZE) break
  }

  if (!idsToDelete.length) {
    logger.info("[abandoned-cart-cleanup] No abandoned carts found")
    return
  }

  for (let i = 0; i < idsToDelete.length; i += BATCH_SIZE) {
    const batch = idsToDelete.slice(i, i + BATCH_SIZE)
    await cartService.deleteCarts(batch)
  }

  logger.info(
    `[abandoned-cart-cleanup] Deleted ${idsToDelete.length} abandoned carts older than ${DAYS_THRESHOLD} days`
  )
}

export const config = {
  name: "abandoned-cart-cleanup",
  schedule: "0 3 * * *",
}
