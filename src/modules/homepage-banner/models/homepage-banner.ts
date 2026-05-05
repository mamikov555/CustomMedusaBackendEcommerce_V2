import { model } from "@medusajs/framework/utils"

const HomepageBanner = model.define("homepage_banner", {
  id: model.id().primaryKey(),
  promotion_id: model.text(),
  image_url: model.text(),
  mobile_image_url: model.text().nullable(),
  alt: model.text().nullable(),
  href: model.text().nullable(),
  position: model.number().default(0),
  enabled: model.boolean().default(true),
}).indexes([
  {
    on: ["enabled"],
  },
  {
    on: ["position"],
  },
  {
    on: ["promotion_id"],
    unique: true,
  },
])

export default HomepageBanner
