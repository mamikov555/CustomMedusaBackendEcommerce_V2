import crypto from "crypto"
import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import type {
  INotificationModuleService,
  ICustomerModuleService,
} from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { emailVerificationEmail } from "../modules/notification-resend/emails/email-verification"

export default async function customerCreatedHandler({
  event,
  container,
}: SubscriberArgs<{ id: string }>) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const notificationService: INotificationModuleService =
    container.resolve(Modules.NOTIFICATION)
  const customerService: ICustomerModuleService =
    container.resolve(Modules.CUSTOMER)

  const customer = await customerService.retrieveCustomer(event.data.id)

  if (!customer.email) {
    return
  }

  const token = crypto.randomBytes(32).toString("hex")
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()

  await customerService.updateCustomers(customer.id, {
    metadata: {
      ...(customer.metadata as Record<string, unknown> ?? {}),
      email_verified: false,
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
    logger.info(`[customer-created] Verification email sent to ${customer.email}`)
  } catch (err: any) {
    logger.error(`[customer-created] Failed to send verification email: ${err.message}`)
  }
}

export const config: SubscriberConfig = {
  event: "customer.created",
}
