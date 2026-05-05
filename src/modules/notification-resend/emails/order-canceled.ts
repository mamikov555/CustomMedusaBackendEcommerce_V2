import { formatCurrency, emailWrapper } from "./_shared"

type CanceledOrderData = {
  order_id: string
  display_id?: number
  customer_name: string
  items: { title: string; quantity: number; unit_price: number }[]
  total: number
  currency_code: string
}

export function orderCanceledEmail(data: CanceledOrderData): {
  subject: string
  html: string
} {
  const orderId = data.display_id ?? data.order_id
  const currency = data.currency_code

  const itemsHtml = data.items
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

  return {
    subject: `Order #${orderId} Has Been Canceled`,
    html: emailWrapper(`
      <h1 style="color: #111;">Your order has been canceled</h1>
      <p>Hi ${data.customer_name},</p>
      <p>Your order <strong>#${orderId}</strong> has been canceled.</p>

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

      <p style="font-size: 18px; font-weight: bold;">
        Total: ${formatCurrency(data.total, currency)}
      </p>

      <p>If a payment was already captured, a refund will be processed to your original payment method. Please allow a few business days for the refund to appear.</p>
    `),
  }
}
