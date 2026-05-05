import { Module } from "@medusajs/framework/utils"
import HomepageBannerModuleService from "./service"

export const HOMEPAGE_BANNER_MODULE = "homepageBanner"

export default Module(HOMEPAGE_BANNER_MODULE, {
  service: HomepageBannerModuleService,
})
