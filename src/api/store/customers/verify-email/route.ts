import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { welcomeEmail } from "../../../../modules/notification-resend/emails/welcome"

/**
 * POST /store/customers/verify-email
 * Public endpoint — no auth required. The customer clicks a link in their
 * verification email which hits this with { token, email }.
 */
export async function POST(
  req: MedusaRequest<{ token: string; email: string }>,
  res: MedusaResponse
) {
  const { token, email } = req.body

  if (!token || !email) {
    return res.status(400).json({ message: "token and email are required" })
  }

  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const customerService = req.scope.resolve(Modules.CUSTOMER)

  const customers = await customerService.listCustomers(
    { email: email.toLowerCase() },
    { take: 1 }
  )

  if (!customers.length) {
    return res.status(404).json({ message: "Invalid verification link" })
  }

  const customer = customers[0]
  const metadata = (customer.metadata ?? {}) as Record<string, unknown>

  if (metadata.email_verified === true) {
    return res.json({ message: "Email already verified", verified: true })
  }

  if (metadata.verification_token !== token) {
    return res.status(400).json({ message: "Invalid verification link" })
  }

  const expiresAt = metadata.verification_token_expires_at as string
  if (expiresAt && new Date(expiresAt) < new Date()) {
    return res.status(400).json({
      message: "Verification link has expired. Please request a new one.",
      expired: true,
    })
  }

  await customerService.updateCustomers(customer.id, {
    metadata: {
      ...metadata,
      email_verified: true,
      verification_token: null,
      verification_token_expires_at: null,
      email_verified_at: new Date().toISOString(),
    },
  })

  logger.info(`[verify-email] Customer ${customer.email} verified`)

  // Send the actual welcome email now that they're verified
  try {
    const notificationService = req.scope.resolve(Modules.NOTIFICATION)
    const { subject, html } = welcomeEmail({
      first_name: customer.first_name ?? undefined,
      email: customer.email,
    })

    await notificationService.createNotifications({
      to: customer.email,
      channel: "email",
      template: "welcome",
      content: { subject, html },
    })
  } catch {
    // Non-critical — verification succeeded even if welcome email fails
  }

  res.json({ message: "Email verified successfully", verified: true })
}
