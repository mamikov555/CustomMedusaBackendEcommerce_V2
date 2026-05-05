import type { Logger } from "@medusajs/framework/types"
import { AbstractFulfillmentProviderService } from "@medusajs/framework/utils"
import type {
  CalculatedShippingOptionPrice,
  CalculateShippingOptionPriceDTO,
  CreateFulfillmentResult,
  CreateShippingOptionDTO,
  FulfillmentDTO,
  FulfillmentItemDTO,
  FulfillmentOption,
  FulfillmentOrderDTO,
  ValidateFulfillmentDataContext,
} from "@medusajs/types"
import type { DeliveryProviderId, DeliveryServiceType } from "./types"

type InjectedDependencies = {
  logger?: Logger
}

export type CourierFulfillmentProviderOptions = {
  enabled?: boolean
  username?: string
  password?: string
  api_key?: string
  api_url?: string
  demo?: boolean
}

type CourierFulfillmentOption = FulfillmentOption & {
  name: string
  provider: DeliveryProviderId
  service_type: DeliveryServiceType
  integration_status: "template"
}

export abstract class CourierFulfillmentProviderService extends AbstractFulfillmentProviderService {
  protected readonly logger?: Logger
  protected readonly provider: DeliveryProviderId
  protected readonly options: CourierFulfillmentProviderOptions

  protected constructor(
    provider: DeliveryProviderId,
    { logger }: InjectedDependencies,
    options: CourierFulfillmentProviderOptions = {}
  ) {
    super()
    this.provider = provider
    this.logger = logger
    this.options = options
  }

  async getFulfillmentOptions(): Promise<CourierFulfillmentOption[]> {
    return [
      {
        id: `${this.provider}_address`,
        name: `${this.provider.toUpperCase()} address delivery`,
        provider: this.provider,
        service_type: "address",
        integration_status: "template",
      },
      {
        id: `${this.provider}_office`,
        name: `${this.provider.toUpperCase()} office pickup`,
        provider: this.provider,
        service_type: "office",
        integration_status: "template",
      },
    ]
  }

  async validateFulfillmentData(
    optionData: Record<string, unknown>,
    data: Record<string, unknown>,
    _context: ValidateFulfillmentDataContext
  ): Promise<Record<string, unknown>> {
    return {
      ...data,
      provider: this.provider,
      service_type: optionData.service_type ?? data.service_type ?? "address",
      office_id: data.office_id,
      office_name: data.office_name,
      office_address: data.office_address,
      recipient_phone: data.recipient_phone,
    }
  }

  async validateOption(data: Record<string, unknown>): Promise<boolean> {
    return (
      !data.service_type ||
      data.service_type === "address" ||
      data.service_type === "office"
    )
  }

  async canCalculate(_data: CreateShippingOptionDTO): Promise<boolean> {
    return true
  }

  async calculatePrice(
    optionData: CalculateShippingOptionPriceDTO["optionData"],
    data: CalculateShippingOptionPriceDTO["data"],
    _context: CalculateShippingOptionPriceDTO["context"]
  ): Promise<CalculatedShippingOptionPrice> {
    const amount = Number(
      data?.amount ?? optionData?.amount ?? optionData?.price ?? 0
    )

    return {
      calculated_amount: Number.isFinite(amount) ? amount : 0,
      is_calculated_price_tax_inclusive: Boolean(
        optionData?.is_tax_inclusive ?? data?.is_tax_inclusive
      ),
    }
  }

  async createFulfillment(
    data: Record<string, unknown>,
    items: Partial<Omit<FulfillmentItemDTO, "fulfillment">>[],
    order: Partial<FulfillmentOrderDTO> | undefined,
    fulfillment: Partial<Omit<FulfillmentDTO, "provider_id" | "data" | "items">>
  ): Promise<CreateFulfillmentResult> {
    this.logger?.warn(
      `[${this.provider}] fulfillment provider is a template skeleton; no courier shipment was created`
    )

    return {
      data: {
        ...data,
        provider: this.provider,
        template_only: true,
        item_count: items.length,
        order_id: order?.id,
        fulfillment_id: fulfillment.id,
      },
      labels: [],
    }
  }

  async cancelFulfillment(data: Record<string, unknown>): Promise<Record<string, unknown>> {
    return {
      ...data,
      provider: this.provider,
      cancelled_in_provider: false,
      template_only: true,
    }
  }

  async createReturnFulfillment(
    fulfillment: Record<string, unknown>
  ): Promise<CreateFulfillmentResult> {
    return {
      data: {
        ...fulfillment,
        provider: this.provider,
        template_only: true,
      },
      labels: [],
    }
  }

  async getFulfillmentDocuments(): Promise<never[]> {
    return []
  }

  async retrieveDocuments(): Promise<void> {
    return undefined
  }

  async getReturnDocuments(): Promise<never[]> {
    return []
  }

  async getShipmentDocuments(): Promise<never[]> {
    return []
  }
}

