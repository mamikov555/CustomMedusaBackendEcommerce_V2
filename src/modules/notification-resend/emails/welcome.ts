import { emailWrapper } from "./_shared"

type WelcomeData = {
  first_name?: string
  email: string
}

export function welcomeEmail(data: WelcomeData): {
  subject: string
  html: string
} {
  const name = data.first_name ?? "there"
  const storefrontUrl =
    process.env.MEDUSA_STOREFRONT_URL ?? "https://your-store.com"

  return {
    subject: "Welcome to Our Store!",
    html: emailWrapper(`
      <h1 style="color: #111;">Welcome, ${name}!</h1>
      <p>Thanks for creating an account with us. We're excited to have you on board.</p>

      <p>Here's what you can do:</p>
      <ul style="line-height: 1.8;">
        <li>Browse our latest products</li>
        <li>Track your orders</li>
        <li>Save items to your wishlist</li>
        <li>Enjoy a faster checkout experience</li>
      </ul>

      <p style="margin: 25px 0;">
        <a href="${storefrontUrl}"
           style="background: #111; color: #fff; padding: 12px 24px; text-decoration: none; border-radius: 4px; display: inline-block;">
          Start Shopping
        </a>
      </p>
    `),
  }
}
