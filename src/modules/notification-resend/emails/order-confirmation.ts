import { formatCurrency, emailWrapper } from "./_shared"

type OrderItem = {
  title: string
  quantity: number
  unit_price: number
  currency_code: string
}

type OrderData = {
  id: string
  email: string
  display_id?: number
  items?: OrderItem[]
  total?: number
  currency_code?: string
  shipping_address?: {
    first_name?: string
    last_name?: string
    address_1?: string
    city?: string
    postal_code?: string
    country_code?: string
  }
  created_at?: string
}

export function orderConfirmationEmail(order: OrderData): {
  subject: string
  html: string
} {
  const customerName =
    order.shipping_address?.first_name ?? "Customer"
  const orderId = order.display_id ?? order.id
  const currency = order.currency_code ?? "usd"

  const itemsHtml = (order.items ?? [])
    .map(
      (item) => `
      <tr>
        <td style="padding: 8px; border-bottom: 1px solid #eee;">${item.title}</td>
        <td style="padding: 8px; border-bottom: 1px solid #eee; text-align: center;">${item.quantity}</td>
        <td style="padding: 8px; border-bottom: 1px solid #eee; text-align: right;">
          ${formatCurrency(item.unit_price, currency)}
        </td>
      </tr>`
    )
    .join("")

  const totalHtml = order.total
    ? `<p style="font-size: 18px; font-weight: bold;">Total: ${formatCurrency(order.total, currency)}</p>`
    : ""

  const addressHtml = order.shipping_address
    ? `
      <p><strong>Shipping to:</strong><br>
      ${order.shipping_address.first_name ?? ""} ${order.shipping_address.last_name ?? ""}<br>
      ${order.shipping_address.address_1 ?? ""}<br>
      ${order.shipping_address.city ?? ""} ${order.shipping_address.postal_code ?? ""}<br>
      ${(order.shipping_address.country_code ?? "").toUpperCase()}</p>`
    : ""

  return {
    subject: `Order Confirmation #${orderId}`,
    html: emailWrapper(`
      <h1 style="color: #111;">Thank you for your order!</h1>
      <p>Hi ${customerName},</p>
      <p>We've received your order <strong>#${orderId}</strong> and it's being processed.</p>

      <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
        <thead>
          <tr style="background: #f5f5f5;">
            <th style="padding: 8px; text-align: left;">Item</th>
            <th style="padding: 8px; text-align: center;">Qty</th>
            <th style="padding: 8px; text-align: right;">Price</th>
          </tr>
        </thead>
        <tbody>
          ${itemsHtml}
        </tbody>
      </table>

      ${totalHtml}
      ${addressHtml}
    `),
  }
}
