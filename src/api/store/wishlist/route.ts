import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  ContainerRegistrationKeys,
  Modules,
} from "@medusajs/framework/utils"

async function requireVerifiedEmail(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
): Promise<boolean> {
  const customerService = req.scope.resolve(Modules.CUSTOMER)
  const customer = await customerService.retrieveCustomer(
    req.auth_context.actor_id
  )
  const metadata = (customer.metadata ?? {}) as Record<string, unknown>
  if (metadata.email_verified !== true) {
    res.status(403).json({
      message: "Please verify your email address before using this feature",
      code: "EMAIL_NOT_VERIFIED",
    })
    return false
  }
  return true
}

/**
 * GET /store/wishlist
 * Returns the authenticated customer's wishlist with enriched product data.
 */
export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) {
  if (!(await requireVerifiedEmail(req, res))) return

  const customerId = req.auth_context.actor_id
  const wishlistService = req.scope.resolve("wishlist")
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)

  const limit = Math.min(parseInt(req.query.limit as string) || 50, 100)
  const offset = parseInt(req.query.offset as string) || 0

  const [items, count] = await wishlistService.listAndCountWishlistItems(
    { customer_id: customerId },
    { skip: offset, take: limit, order: { created_at: "DESC" } }
  )

  if (items.length === 0) {
    return res.json({ wishlist_items: [], count: 0, offset, limit })
  }

  const productIds = items.map((item: any) => item.product_id)

  const { data: products } = await query.graph({
    entity: "product",
    fields: [
      "id",
      "title",
      "handle",
      "thumbnail",
      "status",
      "images.url",
    ],
    filters: { id: productIds },
  })

  const productMap = new Map(products.map((p: any) => [p.id, p]))

  const wishlistItems = items
    .map((item: any) => {
      const product = productMap.get(item.product_id)
      if (!product || product.status !== "published") {
        return null
      }
      return {
        id: item.id,
        product_id: item.product_id,
        created_at: item.created_at,
        product,
      }
    })
    .filter(Boolean)

  res.json({ wishlist_items: wishlistItems, count, offset, limit })
}

/**
 * POST /store/wishlist
 * Adds a product to the customer's wishlist. Idempotent — returns the existing
 * item if the product is already in the wishlist.
 */
export async function POST(
  req: AuthenticatedMedusaRequest<{ product_id: string }>,
  res: MedusaResponse
) {
  if (!(await requireVerifiedEmail(req, res))) return

  const customerId = req.auth_context.actor_id
  const { product_id } = req.body

  if (!product_id || typeof product_id !== "string") {
    return res.status(400).json({ message: "product_id is required" })
  }

  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const wishlistService = req.scope.resolve("wishlist")

  const { data: products } = await query.graph({
    entity: "product",
    fields: ["id", "status"],
    filters: { id: product_id },
  })

  if (!products.length || products[0].status !== "published") {
    return res.status(404).json({ message: "Product not found" })
  }

  const existing = await wishlistService.listWishlistItems({
    customer_id: customerId,
    product_id,
  })

  if (existing.length > 0) {
    return res.json({ wishlist_item: existing[0] })
  }

  try {
    const [item] = await wishlistService.createWishlistItems([
      { customer_id: customerId, product_id },
    ])
    res.status(201).json({ wishlist_item: item })
  } catch (err: any) {
    // Handle race condition: unique constraint violation means another request
    // added the same product between our check and insert.
    if (err.code === "23505" || err.message?.includes("unique")) {
      const [item] = await wishlistService.listWishlistItems({
        customer_id: customerId,
        product_id,
      })
      return res.json({ wishlist_item: item })
    }
    throw err
  }
}
