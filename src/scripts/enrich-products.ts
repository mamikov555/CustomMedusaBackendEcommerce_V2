import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { transformProduct } from "../modules/meilisearch/transformer"

/* ------------------------------------------------------------------ */
/*  Category definitions                                               */
/* ------------------------------------------------------------------ */

const CATEGORIES = [
  { name: "Dress Shirts", handle: "dress-shirts", description: "Formal and evening shirts for special occasions" },
  { name: "Business Shirts", handle: "business-shirts", description: "Professional shirts for the office" },
  { name: "Casual Shirts", handle: "casual-shirts", description: "Relaxed shirts for everyday wear" },
  { name: "Pattern Shirts", handle: "pattern-shirts", description: "Shirts with distinctive patterns and prints" },
  { name: "Premium Shirts", handle: "premium-shirts", description: "Luxury fabrics and premium craftsmanship" },
  { name: "Performance Shirts", handle: "performance-shirts", description: "Technical shirts with modern features" },
]

/* ------------------------------------------------------------------ */
/*  Classification: product → category                                 */
/* ------------------------------------------------------------------ */

// Rules are checked in order — first match wins. More specific rules first.
const CATEGORY_RULES: { category: string; keywords: string[] }[] = [
  {
    category: "dress-shirts",
    keywords: [
      "tuxedo", "evening shirt", "ceremony", "formal shirt", "french cuff",
      "wing collar", "opera collar", "pleated front dress", "marcella bib",
      "black-tie",
    ],
  },
  {
    category: "performance-shirts",
    keywords: [
      "performance stretch", "moisture control", "cooling tech", "quick dry",
      "temperature regulate", "anti-wrinkle", "no-iron", "travel essential",
    ],
  },
  {
    category: "premium-shirts",
    keywords: [
      "sea island cotton", "cashmere blend", "suede touch", "jacquard pattern",
      "double faced", "merino wool", "silk twill", "velvet touch",
      "textured cotton", "piqué cotton",
    ],
  },
  {
    category: "casual-shirts",
    keywords: [
      "linen", "chambray", "denim", "flannel", "seersucker", "camp collar",
      "mandarin collar", "band collar", "garment dyed", "washed linen",
      "cotton linen blend", "grandad", "cuban collar", "resort", "coastal",
      "voile shirt", "corduroy", "tropical",
    ],
  },
  {
    category: "pattern-shirts",
    keywords: [
      "gingham", "madras", "paisley", "dot pattern", "windowpane",
      "tattersall", "houndstooth", "glen plaid", "birdseye", "graph check",
      "micro dot", "tonal stripe", "brushed twill",
    ],
  },
  {
    // Catch-all for remaining shirts — business/office category
    category: "business-shirts",
    keywords: [
      "oxford", "poplin", "bengal stripe", "pinpoint", "royal twill",
      "end-on-end", "micro check", "fine stripe", "broadcloth", "basketweave",
      "herringbone", "royal oxford", "dobby", "button-down", "sateen",
      "cutaway collar", "tab collar", "hidden button", "contrast collar",
      "mother of pearl", "spread collar", "stretch cotton", "spring pastel",
      "winter wool",
    ],
  },
]

function classifyProduct(title: string, description: string): string {
  const text = `${title} ${description}`.toLowerCase()
  for (const rule of CATEGORY_RULES) {
    if (rule.keywords.some((kw) => text.includes(kw))) {
      return rule.category
    }
  }
  return "business-shirts"
}

/* ------------------------------------------------------------------ */
/*  Fabric extraction from title + description                         */
/* ------------------------------------------------------------------ */

// Ordered from most specific to least — first match wins.
const FABRIC_PATTERNS: { pattern: RegExp; fabric: string }[] = [
  // Specific luxury/premium fibers
  { pattern: /sea island cotton/i, fabric: "sea island cotton" },
  { pattern: /egyptian cotton/i, fabric: "egyptian cotton" },
  { pattern: /supima cotton/i, fabric: "supima cotton" },
  { pattern: /swiss cotton/i, fabric: "swiss cotton" },
  // Blends (check before generic fibers)
  { pattern: /silk[- ]?cotton blend/i, fabric: "silk-cotton blend" },
  { pattern: /cashmere[- ]?cotton blend/i, fabric: "cashmere-cotton blend" },
  { pattern: /wool[- ]?cotton blend/i, fabric: "wool-cotton blend" },
  { pattern: /viscose[- ]?cotton blend/i, fabric: "viscose-cotton blend" },
  { pattern: /linen and cotton blend|cotton[- ]?linen blend/i, fabric: "cotton-linen blend" },
  // Specific non-cotton fibers
  { pattern: /merino wool/i, fabric: "merino wool blend" },
  { pattern: /pure silk twill/i, fabric: "silk twill" },
  { pattern: /italian linen/i, fabric: "italian linen" },
  { pattern: /european linen/i, fabric: "european linen" },
  { pattern: /(?<!cotton[- ]?)linen(?![- ]?cotton)/i, fabric: "linen" },
  // Denim family
  { pattern: /selvedge denim/i, fabric: "selvedge denim" },
  { pattern: /denim/i, fabric: "denim" },
  // Cotton weaves (specific before generic)
  { pattern: /chambray/i, fabric: "chambray" },
  { pattern: /flannel/i, fabric: "flannel" },
  { pattern: /seersucker/i, fabric: "seersucker" },
  { pattern: /corduroy/i, fabric: "corduroy" },
  { pattern: /cotton voile|voile/i, fabric: "cotton voile" },
  { pattern: /cotton lawn/i, fabric: "cotton lawn" },
  { pattern: /jacquard/i, fabric: "jacquard" },
  { pattern: /dobby/i, fabric: "dobby cotton" },
  { pattern: /sateen/i, fabric: "sateen cotton" },
  { pattern: /herringbone/i, fabric: "herringbone cotton" },
  { pattern: /basketweave/i, fabric: "basketweave cotton" },
  { pattern: /pinpoint oxford/i, fabric: "pinpoint oxford" },
  { pattern: /royal oxford/i, fabric: "royal oxford" },
  { pattern: /oxford/i, fabric: "oxford cotton" },
  { pattern: /broadcloth/i, fabric: "broadcloth" },
  { pattern: /twill/i, fabric: "twill cotton" },
  { pattern: /poplin/i, fabric: "poplin" },
  { pattern: /piqué|pique/i, fabric: "piqué cotton" },
  { pattern: /marcella/i, fabric: "marcella cotton" },
  { pattern: /madras/i, fabric: "madras cotton" },
  { pattern: /micro[- ]?velvet/i, fabric: "micro-velvet cotton" },
  { pattern: /peached cotton/i, fabric: "peached cotton" },
  { pattern: /two-ply cotton|2-ply cotton|140s cotton/i, fabric: "two-ply cotton" },
  { pattern: /extra-long staple|long-staple/i, fabric: "long-staple cotton" },
  // Performance fabrics
  { pattern: /four-way stretch/i, fabric: "performance stretch" },
  { pattern: /moisture[- ]?management/i, fabric: "performance synthetic" },
  { pattern: /phase-change|outlast/i, fabric: "performance blend" },
  { pattern: /wrinkle-free|non-iron/i, fabric: "wrinkle-free cotton" },
  { pattern: /micro-ventilation/i, fabric: "performance synthetic" },
  // Stretch (after performance)
  { pattern: /stretch|elastane/i, fabric: "stretch cotton" },
  // Generic cotton as last resort (but only if description mentions it as fabric)
  { pattern: /\bcotton\b/i, fabric: "cotton" },
]

function extractFabric(title: string, description: string): string | null {
  // Check title + description combined for best context
  const text = `${title}. ${description}`
  for (const { pattern, fabric } of FABRIC_PATTERNS) {
    if (pattern.test(text)) {
      return fabric
    }
  }
  return null
}

/* ------------------------------------------------------------------ */
/*  Fit extraction from subtitle                                       */
/* ------------------------------------------------------------------ */

function extractFit(subtitle: string | null | undefined): string | null {
  if (!subtitle) return null
  const lower = subtitle.toLowerCase()
  if (lower.includes("slim")) return "slim"
  if (lower.includes("tailored")) return "tailored"
  if (lower.includes("classic")) return "classic"
  if (lower.includes("regular")) return "regular"
  if (lower.includes("relaxed")) return "relaxed"
  if (lower.includes("athletic")) return "athletic"
  if (lower.includes("modern")) return "modern"
  return null
}

/* ------------------------------------------------------------------ */
/*  Meilisearch reindex fields                                         */
/* ------------------------------------------------------------------ */

const REINDEX_FIELDS = [
  "*",
  "categories.*",
  "options.*",
  "variants.*",
  "variants.options.*",
  "tags.*",
  "collection.*",
]

/* ------------------------------------------------------------------ */
/*  Main script                                                        */
/* ------------------------------------------------------------------ */

export default async function enrichProducts({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const productModule = container.resolve(Modules.PRODUCT) as any

  logger.info("[enrich] Starting product enrichment...")

  /* ---- Step 1: Ensure all categories exist ---- */

  const { data: existingCategories } = await query.graph({
    entity: "product_category",
    fields: ["id", "handle", "name"],
  })

  const categoryMap = new Map<string, string>() // handle → id
  for (const cat of existingCategories ?? []) {
    categoryMap.set((cat as any).handle, (cat as any).id)
  }

  for (const catDef of CATEGORIES) {
    if (categoryMap.has(catDef.handle)) {
      logger.info(`[enrich] Category exists: ${catDef.name}`)
    } else {
      const created = await productModule.createProductCategories([{
        name: catDef.name,
        handle: catDef.handle,
        description: catDef.description,
        is_active: true,
        is_internal: false,
      }])
      const cat = Array.isArray(created) ? created[0] : created
      categoryMap.set(catDef.handle, cat.id)
      logger.info(`[enrich] Created category: ${catDef.name} (${cat.id})`)
    }
  }

  /* ---- Step 2: Fetch all published products ---- */

  let offset = 0
  const allProducts: any[] = []
  while (true) {
    const { data: batch } = await query.graph({
      entity: "product",
      fields: ["id", "title", "subtitle", "description", "handle", "metadata"],
      filters: { status: "published" },
      pagination: { take: 100, skip: offset },
    })
    if (!batch.length) break
    allProducts.push(...batch)
    offset += 100
  }

  logger.info(`[enrich] Found ${allProducts.length} published products to enrich`)

  /* ---- Step 3: Update each product with metadata + category ---- */

  let updated = 0
  let failed = 0
  const stats = { categories: {} as Record<string, number>, fabrics: 0, fits: 0 }

  for (const product of allProducts) {
    const categoryHandle = classifyProduct(product.title ?? "", product.description ?? "")
    const categoryId = categoryMap.get(categoryHandle)
    const fabric = extractFabric(product.title ?? "", product.description ?? "")
    const fit = extractFit(product.subtitle)

    // Track stats
    stats.categories[categoryHandle] = (stats.categories[categoryHandle] ?? 0) + 1
    if (fabric) stats.fabrics++
    if (fit) stats.fits++

    try {
      await productModule.updateProducts(product.id, {
        metadata: {
          ...(product.metadata || {}),
          ...(fabric && { fabric }),
          ...(fit && { fit }),
        },
        ...(categoryId && { categories: [{ id: categoryId }] }),
      })
      updated++

      if (updated % 10 === 0 || updated === allProducts.length) {
        logger.info(`[enrich] Progress: ${updated}/${allProducts.length} products updated`)
      }
    } catch (error: any) {
      failed++
      logger.error(`[enrich] Failed to update "${product.title}": ${error.message}`)
    }
  }

  logger.info(`[enrich] Product updates complete: ${updated} updated, ${failed} failed`)
  logger.info(`[enrich] Category distribution: ${JSON.stringify(stats.categories)}`)
  logger.info(`[enrich] Fabric extracted: ${stats.fabrics}/${allProducts.length}`)
  logger.info(`[enrich] Fit extracted: ${stats.fits}/${allProducts.length}`)

  /* ---- Step 4: Reindex Meilisearch ---- */

  let meilisearchService: any
  try {
    meilisearchService = container.resolve("meilisearch")
  } catch {
    logger.warn("[enrich] Meilisearch module not registered, skipping reindex")
    return
  }

  const healthy = await meilisearchService.getHealth()
  if (!healthy) {
    logger.warn("[enrich] Meilisearch not reachable, skipping reindex")
    return
  }

  logger.info("[enrich] Starting Meilisearch reindex...")

  offset = 0
  const allDocs: any[] = []
  while (true) {
    const { data: products } = await query.graph({
      entity: "product",
      fields: REINDEX_FIELDS,
      filters: { status: "published" },
      pagination: { take: 100, skip: offset },
    })
    if (!products.length) break
    allDocs.push(...products.map((p: any) => transformProduct(p)))
    offset += 100
  }

  await meilisearchService.fullReindex(allDocs)
  logger.info(`[enrich] Reindexed ${allDocs.length} products in Meilisearch`)
  logger.info("[enrich] Done! All products enriched and reindexed.")
}
