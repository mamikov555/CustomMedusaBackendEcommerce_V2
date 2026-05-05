import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

type PolicyName =
  | "auth"
  | "cart_mutation"
  | "store_read"
  | "admin"
  | "default"

type Policy = {
  limit: number
  windowSeconds: number
}

type RedisLike = {
  incr(key: string): Promise<number>
  expire(key: string, seconds: number): Promise<unknown>
}

const memoryBuckets = new Map<string, { count: number; resetAt: number }>()
let redisClientPromise: Promise<RedisLike | null> | null = null

function parsePolicy(raw: string | undefined, fallback: Policy): Policy {
  if (!raw) return fallback
  const [limit, windowSeconds] = raw.split("/").map((value) => Number(value))
  if (!Number.isFinite(limit) || !Number.isFinite(windowSeconds) || limit < 1 || windowSeconds < 1) {
    return fallback
  }
  return { limit, windowSeconds }
}

function policyFor(name: PolicyName): Policy {
  const defaults: Record<PolicyName, Policy> = {
    auth: { limit: 20, windowSeconds: 60 },
    cart_mutation: { limit: 120, windowSeconds: 60 },
    store_read: { limit: 600, windowSeconds: 60 },
    admin: { limit: 300, windowSeconds: 60 },
    default: { limit: 300, windowSeconds: 60 },
  }

  const envKey = `RATE_LIMIT_${name.toUpperCase()}`
  return parsePolicy(process.env[envKey], defaults[name])
}

function clientIp(req: MedusaRequest): string {
  const forwarded = req.headers["x-forwarded-for"]
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim()
  }
  return req.ip || req.socket.remoteAddress || "unknown"
}

async function redisClient(): Promise<RedisLike | null> {
  const url = process.env.RATE_LIMIT_REDIS_URL || process.env.REDIS_URL
  if (!url) return null

  if (!redisClientPromise) {
    redisClientPromise = import("ioredis")
      .then((mod) => {
        const Redis = ((mod as any).default || mod) as any
        return new Redis(url, {
          enableOfflineQueue: false,
          maxRetriesPerRequest: 1,
          lazyConnect: false,
        }) as RedisLike
      })
      .catch(() => null)
  }

  return redisClientPromise
}

async function hitBucket(key: string, policy: Policy): Promise<number> {
  const redis = await redisClient()
  if (redis) {
    const count = await redis.incr(key)
    if (count === 1) {
      await redis.expire(key, policy.windowSeconds)
    }
    return count
  }

  const now = Date.now()
  const current = memoryBuckets.get(key)
  if (!current || current.resetAt <= now) {
    memoryBuckets.set(key, {
      count: 1,
      resetAt: now + policy.windowSeconds * 1000,
    })
    return 1
  }

  current.count += 1
  return current.count
}

export function rateLimit(policyName: PolicyName) {
  return async function rateLimitMiddleware(
    req: MedusaRequest,
    res: MedusaResponse,
    next: MedusaNextFunction
  ) {
    if (process.env.RATE_LIMIT_ENABLED === "false") {
      next()
      return
    }

    const policy = policyFor(policyName)
    const path = req.path || req.originalUrl?.split("?")[0] || req.url?.split("?")[0] || ""
    const ip = clientIp(req)
    const windowId = Math.floor(Date.now() / (policy.windowSeconds * 1000))
    const key = `rate:${policyName}:${ip}:${windowId}`

    try {
      const count = await hitBucket(key, policy)
      res.setHeader("x-ratelimit-limit", String(policy.limit))
      res.setHeader("x-ratelimit-window", String(policy.windowSeconds))

      if (count > policy.limit) {
        const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
        logger.warn(
          JSON.stringify({
            event: "rate_limited",
            policy: policyName,
            method: req.method,
            path,
            ip,
            limit: policy.limit,
            window_seconds: policy.windowSeconds,
          })
        )
        res.status(429).json({
          message: "Too many requests. Please try again shortly.",
        })
        return
      }
    } catch {
      // Do not make Redis/rate-limit outages block storefront traffic.
    }

    next()
  }
}
