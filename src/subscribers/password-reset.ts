import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import type { INotificationModuleService, ICustomerModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { passwordResetEmail } from "../modules/notification-resend/emails/password-reset"

type PasswordResetData = {
  entity_id: string
  actor_type: string
  token: string
  metadata?: Record<string, unknown>
}

export default async function passwordResetHandler({
  event,
  container,
}: SubscriberArgs<PasswordResetData>) {
  if (event.data.actor_type !== "customer") {
    return
  }

  const notificationService: INotificationModuleService =
    container.resolve(Modules.NOTIFICATION)
  const customerService: ICustomerModuleService =
    container.resolve(Modules.CUSTOMER)

  const customer = await customerService.retrieveCustomer(
    event.data.entity_id
  )

  if (!customer.email) {
    return
  }

  const { subject, html } = passwordResetEmail({
    email: customer.email,
    first_name: customer.first_name ?? undefined,
    token: event.data.token,
  })

  await notificationService.createNotifications({
    to: customer.email,
    channel: "email",
    template: "password-reset",
    content: { subject, html },
  })
}

export const config: SubscriberConfig = {
  event: "auth.password_reset",
}
