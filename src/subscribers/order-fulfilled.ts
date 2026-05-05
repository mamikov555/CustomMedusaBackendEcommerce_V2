import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import type {
  INotificationModuleService,
  IOrderModuleService,
  IFulfillmentModuleService,
} from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { shipmentConfirmationEmail } from "../modules/notification-resend/emails/shipment-confirmation"

type FulfillmentCreatedData = {
  order_id: string
  fulfillment_id: string
  no_notification?: boolean
}

export default async function orderFulfilledHandler({
  event,
  container,
}: SubscriberArgs<FulfillmentCreatedData>) {
  if (event.data.no_notification) {
    return
  }

  const notificationService: INotificationModuleService =
    container.resolve(Modules.NOTIFICATION)
  const orderService: IOrderModuleService =
    container.resolve(Modules.ORDER)
  const fulfillmentService: IFulfillmentModuleService =
    container.resolve(Modules.FULFILLMENT)

  const order = await orderService.retrieveOrder(event.data.order_id, {
    relations: ["items", "shipping_address"],
  })

  if (!order.email) {
    return
  }

  let trackingNumber: string | undefined
  try {
    const fulfillment = await fulfillmentService.retrieveFulfillment(
      event.data.fulfillment_id,
      { relations: ["labels"] }
    )
    trackingNumber = fulfillment.labels?.[0]?.tracking_number
  } catch {
    // Fulfillment details unavailable — proceed without tracking
  }

  const customerName =
    order.shipping_address?.first_name ?? "Customer"

  const { subject, html } = shipmentConfirmationEmail({
    order_id: order.id,
    display_id: order.display_id,
    customer_name: customerName,
    items: (order.items ?? []).map((item) => ({
      title: item.title,
      quantity: item.quantity,
    })),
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
    tracking_number: trackingNumber,
  })

  await notificationService.createNotifications({
    to: order.email,
    channel: "email",
    template: "shipment-confirmation",
    content: { subject, html },
  })
}

export const config: SubscriberConfig = {
  event: "order.fulfillment_created",
}
