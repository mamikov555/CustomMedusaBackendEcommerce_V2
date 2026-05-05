import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import type { INotificationModuleService, IOrderModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { returnConfirmationEmail } from "../modules/notification-resend/emails/return-confirmation"

type ReturnReceivedData = {
  order_id: string
  return_id: string
}

export default async function returnReceivedHandler({
  event,
  container,
}: SubscriberArgs<ReturnReceivedData>) {
  const notificationService: INotificationModuleService =
    container.resolve(Modules.NOTIFICATION)
  const orderService: IOrderModuleService =
    container.resolve(Modules.ORDER)

  const order = await orderService.retrieveOrder(event.data.order_id, {
    relations: ["items", "shipping_address"],
  })

  if (!order.email) {
    return
  }

  const orderReturn = await orderService.retrieveReturn(
    event.data.return_id,
    { relations: ["items"] }
  )

  const orderItemsMap = new Map(
    (order.items ?? []).map((item) => [item.id, item])
  )

  const returnItems = (orderReturn.items ?? []).map((ri) => {
    const orderItem = orderItemsMap.get(ri.item_id)
    return {
      title: orderItem?.title ?? "Item",
      quantity: ri.quantity,
    }
  })

  const customerName =
    order.shipping_address?.first_name ?? "Customer"
  const currency = order.currency_code ?? "usd"

  const { subject, html } = returnConfirmationEmail({
    order_id: order.id,
    display_id: order.display_id,
    customer_name: customerName,
    items: returnItems,
    refund_amount:
      orderReturn.refund_amount != null
        ? Number(orderReturn.refund_amount)
        : undefined,
    currency_code: currency,
  })

  await notificationService.createNotifications({
    to: order.email,
    channel: "email",
    template: "return-confirmation",
    content: { subject, html },
  })
}

export const config: SubscriberConfig = {
  event: "order.return_received",
}
