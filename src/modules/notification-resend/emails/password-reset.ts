import { emailWrapper } from "./_shared"

type PasswordResetData = {
  email: string
  first_name?: string
  token: string
}

export function passwordResetEmail(data: PasswordResetData): {
  subject: string
  html: string
} {
  const name = data.first_name ?? "there"
  const storefrontUrl =
    process.env.MEDUSA_STOREFRONT_URL ?? "https://your-store.com"
  const resetLink = `${storefrontUrl}/reset-password?token=${data.token}&email=${encodeURIComponent(data.email)}`

  return {
    subject: "Reset Your Password",
    html: emailWrapper(`
      <h1 style="color: #111;">Password Reset Request</h1>
      <p>Hi ${name},</p>
      <p>We received a request to reset the password for your account. Click the button below to choose a new password:</p>

      <p style="margin: 25px 0;">
        <a href="${resetLink}"
           style="background: #111; color: #fff; padding: 12px 24px; text-decoration: none; border-radius: 4px; display: inline-block;">
          Reset Password
        </a>
      </p>

      <p style="color: #666; font-size: 14px;">This link expires in 1 hour.</p>
      <p style="color: #666; font-size: 14px;">If you didn't request a password reset, you can safely ignore this email. Your password will remain unchanged.</p>
    `),
  }
}
