import crypto from "crypto"
import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { emailVerificationEmail } from "../../../../../modules/notification-resend/emails/email-verification"

/**
 * POST /store/customers/me/resend-verification
 * Auth required. Generates a fresh token and resends the verification email.
 * Rate-limited to one resend per 60 seconds via the token expiry check.
 */
export async function POST(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) {
  const customerId = req.auth_context.actor_id
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const customerService = req.scope.resolve(Modules.CUSTOMER)
  const notificationService = req.scope.resolve(Modules.NOTIFICATION)

  const customer = await customerService.retrieveCustomer(customerId)
  const metadata = (customer.metadata ?? {}) as Record<string, unknown>

  if (metadata.email_verified === true) {
    return res.json({ message: "Email already verified", verified: true })
  }

  // Simple rate limit: don't regenerate if the last token was created < 60s ago
  const lastExpiry = metadata.verification_token_expires_at as string
  if (lastExpiry) {
    const createdAt = new Date(lastExpiry).getTime() - 24 * 60 * 60 * 1000
    if (Date.now() - createdAt < 60_000) {
      return res.status(429).json({
        message: "Please wait before requesting another verification email",
      })
    }
  }

  const token = crypto.randomBytes(32).toString("hex")
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()

  await customerService.updateCustomers(customer.id, {
    metadata: {
      ...metadata,
      verification_token: token,
      verification_token_expires_at: expiresAt,
    },
  })

  const storefrontUrl =
    process.env.MEDUSA_STOREFRONT_URL ?? "http://localhost:4321"
  const verificationUrl = `${storefrontUrl}/verify-email?token=${token}&email=${encodeURIComponent(customer.email)}`

  const { subject, html } = emailVerificationEmail({
    first_name: customer.first_name ?? undefined,
    email: customer.email,
    verification_url: verificationUrl,
  })

  try {
    await notificationService.createNotifications({
      to: customer.email,
      channel: "email",
      template: "email-verification",
      content: { subject, html },
    })
    logger.info(`[resend-verification] Sent to ${customer.email}`)
  } catch (err: any) {
    logger.error(`[resend-verification] Failed: ${err.message}`)
    return res.status(500).json({ message: "Failed to send verification email" })
  }

  res.json({ message: "Verification email sent" })
}
