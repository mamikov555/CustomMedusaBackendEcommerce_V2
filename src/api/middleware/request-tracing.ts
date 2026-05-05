import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

function requestId(req: MedusaRequest): string {
  const incoming = req.headers["x-request-id"]
  if (typeof incoming === "string" && incoming.trim()) {
    return incoming
  }
  return `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

function routeFamily(path: string): string {
  if (path.startsWith("/admin")) return "admin"
  if (path.startsWith("/auth")) return "auth"
  if (path.startsWith("/store/carts")) return "store.cart"
  if (path.startsWith("/store/products/filtered")) return "store.products.filtered"
  if (path.startsWith("/store/search")) return "store.search"
  if (path.startsWith("/store")) return "store"
  return "other"
}

export async function requestTracing(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
) {
  const id = requestId(req)
  const started = process.hrtime.bigint()
  const path = req.path || req.originalUrl?.split("?")[0] || req.url?.split("?")[0] || ""

  res.setHeader("x-request-id", id)

  res.on("finish", () => {
    const durationMs = Number(process.hrtime.bigint() - started) / 1_000_000
    const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
    logger.info(
      JSON.stringify({
        event: "http_request",
        request_id: id,
        method: req.method,
        path,
        route_family: routeFamily(path),
        status: res.statusCode,
        duration_ms: Math.round(durationMs),
      })
    )
  })

  next()
}
