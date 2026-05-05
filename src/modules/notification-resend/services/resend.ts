import {
  AbstractNotificationProviderService,
  MedusaError,
} from "@medusajs/framework/utils"
import { Resend } from "resend"
import type { Logger } from "@medusajs/framework/types"
import type { ProviderSendNotificationDTO, ProviderSendNotificationResultsDTO } from "@medusajs/framework/types"

type ResendOptions = {
  api_key: string
  from: string
}

type InjectedDependencies = {
  logger: Logger
}

export class ResendNotificationService extends AbstractNotificationProviderService {
  static identifier = "notification-resend"

  private resend_: Resend
  private config_: ResendOptions
  private logger_: Logger

  constructor({ logger }: InjectedDependencies, options: ResendOptions) {
    super()
    this.logger_ = logger
    this.config_ = {
      apiKey: options.api_key,
      from: options.from,
    } as any
    this.config_ = options
    this.resend_ = new Resend(options.api_key)
  }

  async send(
    notification: ProviderSendNotificationDTO
  ): Promise<ProviderSendNotificationResultsDTO> {
    if (!notification) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "No notification information provided"
      )
    }

    const from = notification.from?.trim() || this.config_.from

    const attachments = Array.isArray(notification.attachments)
      ? notification.attachments.map((a) => ({
          content: Buffer.from(a.content ?? "", "base64"),
          filename: a.filename ?? "attachment",
          content_type: a.content_type,
        }))
      : undefined

    try {
      // Support both inline content (subject+html) and template-based
      if (notification.content?.subject) {
        const { data, error } = await this.resend_.emails.send({
          from,
          to: notification.to,
          subject: notification.content.subject,
          html: notification.content.html ?? "",
          attachments,
        })

        if (error) {
          throw new Error(error.message)
        }

        this.logger_.info(
          `Resend email sent to ${notification.to}: ${data?.id}`
        )
        return { id: data?.id }
      }

      // Template-based: use data as template variables, template as subject fallback
      const { data, error } = await this.resend_.emails.send({
        from,
        to: notification.to,
        subject: (notification.data?.subject as string) ?? notification.template,
        html: (notification.data?.html as string) ?? "",
        attachments,
      })

      if (error) {
        throw new Error(error.message)
      }

      this.logger_.info(
        `Resend email sent to ${notification.to}: ${data?.id}`
      )
      return { id: data?.id }
    } catch (error: any) {
      this.logger_.error(`Resend email failed: ${error.message}`)
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        `Failed to send email via Resend: ${error.message}`
      )
    }
  }
}
