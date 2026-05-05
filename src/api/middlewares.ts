import {
  defineMiddlewares,
  authenticate,
} from "@medusajs/framework/http"
import { rateLimit } from "./middleware/rate-limit"
import { requestTracing } from "./middleware/request-tracing"

export default defineMiddlewares({
  routes: [
    {
      matcher: /\/(store|admin|auth)(\/.*)?/,
      middlewares: [requestTracing],
    },
    {
      matcher: /\/images\/optimized(\/.*)?/,
      middlewares: [requestTracing, rateLimit("store_read")],
    },
    {
      matcher: /\/auth(\/.*)?/,
      middlewares: [rateLimit("auth")],
    },
    {
      matcher: /\/store\/customers(\/.*)?/,
      middlewares: [rateLimit("auth")],
    },
    {
      matcher: /\/store\/carts\/.*\/(line-items|promotions|shipping-methods|complete)(\/.*)?/,
      middlewares: [rateLimit("cart_mutation")],
    },
    {
      matcher: /\/store\/(products|product-categories|collections|regions|search|homepage-banners|promotions)(\/.*)?/,
      middlewares: [rateLimit("store_read")],
    },
    {
      matcher: /\/admin(\/.*)?/,
      middlewares: [rateLimit("admin")],
    },
    {
      matcher: "/store/wishlist",
      middlewares: [authenticate("customer", ["session", "bearer"])],
    },
    {
      matcher: "/store/wishlist/*",
      middlewares: [authenticate("customer", ["session", "bearer"])],
    },
    {
      matcher: "/store/customers/me/resend-verification",
      middlewares: [authenticate("customer", ["session", "bearer"])],
    },
  ],
})
