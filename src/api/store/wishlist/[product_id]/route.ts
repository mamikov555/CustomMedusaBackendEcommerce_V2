import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"

/**
 * DELETE /store/wishlist/:product_id
 * Removes a product from the customer's wishlist by product_id.
 */
export async function DELETE(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) {
  const customerId = req.auth_context.actor_id
  const { product_id } = req.params

  const customerService = req.scope.resolve(Modules.CUSTOMER)
  const customer = await customerService.retrieveCustomer(customerId)
  const metadata = (customer.metadata ?? {}) as Record<string, unknown>
  if (metadata.email_verified !== true) {
    return res.status(403).json({
      message: "Please verify your email address before using this feature",
      code: "EMAIL_NOT_VERIFIED",
    })
  }

  const wishlistService = req.scope.resolve("wishlist")

  const items = await wishlistService.listWishlistItems({
    customer_id: customerId,
    product_id,
  })

  if (items.length === 0) {
    return res.status(404).json({ message: "Wishlist item not found" })
  }

  await wishlistService.deleteWishlistItems([items[0].id])

  res.json({ product_id, object: "wishlist_item", deleted: true })
}
