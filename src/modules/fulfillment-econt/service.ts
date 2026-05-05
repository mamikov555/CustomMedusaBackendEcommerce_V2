import type { Logger } from "@medusajs/framework/types"
import {
  CourierFulfillmentProviderService,
  type CourierFulfillmentProviderOptions,
} from "../../lib/delivery"

type InjectedDependencies = {
  logger?: Logger
}

export default class EcontFulfillmentProviderService extends CourierFulfillmentProviderService {
  static identifier = "econt"

  constructor(
    dependencies: InjectedDependencies,
    options: CourierFulfillmentProviderOptions = {}
  ) {
    super("econt", dependencies, options)
  }
}

