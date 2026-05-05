import { formatCurrency, emailWrapper } from "./_shared"

type ReturnData = {
  order_id: string
  display_id?: number
  customer_name: string
  items: { title: string; quantity: number }[]
  refund_amount?: number
  currency_code: string
}

export function returnConfirmationEmail(data: ReturnData): {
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
      </tr>`
    )
    .join("")

  const refundHtml =
    data.refund_amount != null
      ? `<p style="font-size: 18px; font-weight: bold;">Refund amount: ${formatCurrency(data.refund_amount, currency)}</p>
         <p>The refund will be processed to your original payment method. Please allow a few business days for it to appear.</p>`
      : ""

  return {
    subject: `Return Received for Order #${orderId}`,
    html: emailWrapper(`
      <h1 style="color: #111;">We've received your return</h1>
      <p>Hi ${data.customer_name},</p>
      <p>Your return for order <strong>#${orderId}</strong> has been received and processed.</p>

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

      ${refundHtml}
    `),
  }
}
