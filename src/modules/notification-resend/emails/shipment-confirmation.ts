import { emailWrapper } from "./_shared"

type ShipmentData = {
  order_id: string
  display_id?: number
  customer_name: string
  items: { title: string; quantity: number }[]
  shipping_address?: {
    first_name?: string
    last_name?: string
    address_1?: string
    city?: string
    postal_code?: string
    country_code?: string
  }
  tracking_number?: string
}

export function shipmentConfirmationEmail(data: ShipmentData): {
  subject: string
  html: string
} {
  const orderId = data.display_id ?? data.order_id

  const itemsHtml = data.items
    .map(
      (item) => `
      <tr>
        <td style="padding: 8px; border-bottom: 1px solid #eee;">${item.title}</td>
        <td style="padding: 8px; border-bottom: 1px solid #eee; text-align: center;">${item.quantity}</td>
      </tr>`
    )
    .join("")

  const trackingHtml = data.tracking_number
    ? `<p><strong>Tracking number:</strong> ${data.tracking_number}</p>`
    : ""

  const addressHtml = data.shipping_address
    ? `
      <p><strong>Shipping to:</strong><br>
      ${data.shipping_address.first_name ?? ""} ${data.shipping_address.last_name ?? ""}<br>
      ${data.shipping_address.address_1 ?? ""}<br>
      ${data.shipping_address.city ?? ""} ${data.shipping_address.postal_code ?? ""}<br>
      ${(data.shipping_address.country_code ?? "").toUpperCase()}</p>`
    : ""

  return {
    subject: `Your Order #${orderId} Has Shipped`,
    html: emailWrapper(`
      <h1 style="color: #111;">Your order is on its way!</h1>
      <p>Hi ${data.customer_name},</p>
      <p>Great news — your order <strong>#${orderId}</strong> has been shipped.</p>

      ${trackingHtml}

      <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
        <thead>
          <tr style="background: #f5f5f5;">
            <th style="padding: 8px; text-align: left;">Item</th>
            <th style="padding: 8px; text-align: center;">Qty</th>
          </tr>
        </thead>
        <tbody>
          ${itemsHtml}
        </tbody>
      </table>

      ${addressHtml}
    `),
  }
}
