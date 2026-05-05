export function formatCurrency(amount: number, currency: string): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(amount)
}

export function emailWrapper(content: string): string {
  return `
    <div style="max-width: 600px; margin: 0 auto; font-family: Arial, sans-serif; color: #333;">
      ${content}
      <p style="margin-top: 30px; color: #666; font-size: 14px;">
        If you have any questions, reply to this email.
      </p>
    </div>
  `
}
