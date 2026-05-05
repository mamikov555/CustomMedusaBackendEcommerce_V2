import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import type { INotificationModuleService, IOrderModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { orderCanceledEmail } from "../modules/notification-resend/emails/order-canceled"

export default async function orderCanceledHandler({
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

  const customerName =
    order.shipping_address?.first_name ?? "Customer"
  const currency = order.currency_code ?? "usd"

  const { subject, html } = orderCanceledEmail({
    order_id: order.id,
    display_id: order.display_id,
    customer_name: customerName,
    items: (order.items ?? []).map((item) => ({
      title: item.title,
      quantity: item.quantity,
      unit_price: Number(item.unit_price),
    })),
    total: Number(order.total),
    currency_code: currency,
  })

  await notificationService.createNotifications({
    to: order.email,
    channel: "email",
    template: "order-canceled",
    content: { subject, html },
  })
}

export const config: SubscriberConfig = {
  event: "order.canceled",
}
