import { emailWrapper } from "./_shared"

type VerificationData = {
  first_name?: string
  email: string
  verification_url: string
}

export function emailVerificationEmail(data: VerificationData): {
  subject: string
  html: string
} {
  const name = data.first_name ?? "there"

  return {
    subject: "Verify your email address",
    html: emailWrapper(`
      <h1 style="color: #111;">Welcome, ${name}!</h1>
      <p>Thanks for creating an account. Please verify your email address to get started.</p>

      <p style="margin: 30px 0; text-align: center;">
        <a href="${data.verification_url}"
           style="background: #111; color: #fff; padding: 14px 32px; text-decoration: none; border-radius: 4px; display: inline-block; font-size: 16px;">
          Verify Email Address
        </a>
      </p>

      <p style="color: #666; font-size: 14px;">
        This link expires in 24 hours. If you didn't create this account, you can safely ignore this email.
      </p>

      <p style="color: #999; font-size: 12px; margin-top: 20px; word-break: break-all;">
        Or copy this link: ${data.verification_url}
      </p>
    `),
  }
}
