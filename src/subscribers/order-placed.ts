import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import type { INotificationModuleService, IOrderModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { orderConfirmationEmail } from "../modules/notification-resend/emails/order-confirmation"

export default async function orderPlacedHandler({
  event,
  container,
}: SubscriberArgs<{ id: string }>) {
  const notificationService: INotificationModuleService =
    container.resolve(Modules.NOTIFICATION)
  const orderService: IOrderModuleService =
    container.resolve(Modules.ORDER)

  const order = await orderService.retrieveOrder(event.data.id, {
    relations: ["items", "shipping_address"],
  })

  if (!order.email) {
    return
  }

  const { subject, html } = orderConfirmationEmail({
    id: order.id,
    email: order.email,
    display_id: order.display_id,
    items: order.items?.map((item) => ({
      title: item.title,
      quantity: item.quantity,
      unit_price: Number(item.unit_price),
      currency_code: order.currency_code,
    })),
    total: Number(order.total),
    currency_code: order.currency_code,
    shipping_address: order.shipping_address
      ? {
          first_name: order.shipping_address.first_name ?? undefined,
          last_name: order.shipping_address.last_name ?? undefined,
          address_1: order.shipping_address.address_1 ?? undefined,
          city: order.shipping_address.city ?? undefined,
          postal_code: order.shipping_address.postal_code ?? undefined,
          country_code: order.shipping_address.country_code ?? undefined,
        }
      : undefined,
    created_at: order.created_at?.toString(),
  })

  await notificationService.createNotifications({
    to: order.email,
    channel: "email",
    template: "order-confirmation",
    content: { subject, html },
  })
}

export const config: SubscriberConfig = {
  event: "order.placed",
}
