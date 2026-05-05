import { MedusaService } from "@medusajs/framework/utils"
import HomepageBanner from "./models/homepage-banner"

class HomepageBannerModuleService extends MedusaService({
  HomepageBanner,
}) {}

export default HomepageBannerModuleService
