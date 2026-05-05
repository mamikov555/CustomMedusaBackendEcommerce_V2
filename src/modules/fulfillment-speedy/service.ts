import type { Logger } from "@medusajs/framework/types"
import {
  CourierFulfillmentProviderService,
  type CourierFulfillmentProviderOptions,
} from "../../lib/delivery"

type InjectedDependencies = {
  logger?: Logger
}

export default class SpeedyFulfillmentProviderService extends CourierFulfillmentProviderService {
  static identifier = "speedy"

  constructor(
    dependencies: InjectedDependencies,
    options: CourierFulfillmentProviderOptions = {}
  ) {
    super("speedy", dependencies, options)
  }
}

