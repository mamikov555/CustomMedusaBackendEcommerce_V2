import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import {
  ContainerRegistrationKeys,
  QueryContext,
} from "@medusajs/framework/utils"
import type MeilisearchModuleService from "../../../../modules/meilisearch/service"
import {
  type ActiveFilterValues,
  buildStorefrontFilters,
  extractCoreSearchTerms,
  extractFilterValues,
  getFacetableFilterDefinitions,
  labelFromValue,
  parseDynamicFilterParams,
  toFilterAttribute,
} from "../../../../lib/storefront-filters"

/* ------------------------------------------------------------------ */
/*  Constants                                                          */
/* ------------------------------------------------------------------ */

type P = Record<string, any>

/* ------------------------------------------------------------------ */
/*  Query param helpers                                                */
/* ------------------------------------------------------------------ */

function toArray(raw: unknown): string[] {
  if (!raw) return []
  if (Array.isArray(raw)) return raw.map(String)
  return [String(raw)]
}

function param(query: Record<string, any>, name: string): string[] {
  return toArray(query[name] ?? query[`${name}[]`])
}

/* ------------------------------------------------------------------ */
/*  Shared types                                                       */
/* ------------------------------------------------------------------ */

interface ActiveFilters {
  categoryHandles: string[]
  filterValues: ActiveFilterValues
  q: string
}

/* ------------------------------------------------------------------ */
/*  Facet response builders                                            */
/* ------------------------------------------------------------------ */

/** Build the facets response from Meilisearch facetDistribution data. */
function buildFacetResponse(
  facetDistribution: Record<string, Record<string, number>>,
  categoryNameMap: Map<string, string>,
  activeFilters: ActiveFilterValues
) {
  const categories = Object.entries(facetDistribution.category_handles ?? {})
    .map(([handle, count]) => ({
      handle,
      name: categoryNameMap.get(handle) ?? labelFromValue(handle),
      count,
    }))
    .sort((a, b) => b.count - a.count)

  const dynamicFacets = getFacetableFilterDefinitions().reduce<
    Record<string, { value: string; label: string; count: number }[]>
  >((acc, definition) => {
    const distribution = facetDistribution[toFilterAttribute(definition.key)] ?? {}
    acc[definition.key] = Object.entries(distribution)
      .map(([value, count]) => ({
        value,
        label: labelFromValue(value),
        count,
      }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    return acc
  }, {})

  return {
    categories,
    ...dynamicFacets,
    // Legacy aliases for existing storefronts while the template migrates.
    fabrics: dynamicFacets.fabric ?? [],
    fits: dynamicFacets.fit ?? [],
    colors: dynamicFacets.color ?? [],
    sizes: dynamicFacets.size ?? [],
    filters: buildStorefrontFilters(facetDistribution, activeFilters),
  }
}

/* ------------------------------------------------------------------ */
/*  Price helpers (for price-based sorting after Meilisearch)          */
/* ------------------------------------------------------------------ */

function lowestPrice(p: P): number {
  let min = Infinity
  for (const v of p.variants ?? []) {
    const amt = v.calculated_price?.calculated_amount
    if (amt != null && amt < min) min = amt
  }
  return min === Infinity ? 0 : min
}

function sortByPrice(products: P[], direction: "asc" | "desc"): P[] {
  const out = [...products]
  return direction === "asc"
    ? out.sort((a, b) => lowestPrice(a) - lowestPrice(b))
    : out.sort((a, b) => lowestPrice(b) - lowestPrice(a))
}

/* ------------------------------------------------------------------ */
/*  Resolve region → currency_code                                     */
/* ------------------------------------------------------------------ */

async function resolveRegionCurrency(
  query: any,
  regionId: string | undefined
): Promise<{ regionId?: string; currencyCode?: string }> {
  if (!regionId) return {}
  try {
    const {
      data: [region],
    } = await query.graph({
      entity: "region",
      fields: ["id", "currency_code"],
      filters: { id: regionId },
    })
    if (region?.currency_code) {
      return { regionId, currencyCode: region.currency_code }
    }
  } catch {
    // Invalid region — skip pricing
  }
  return {}
}

/* ------------------------------------------------------------------ */
/*  Fetch products by IDs with lean field selection                     */
/* ------------------------------------------------------------------ */

async function fetchProductsByIds(
  query: any,
  ids: string[],
  regionId?: string,
  currencyCode?: string
): Promise<P[]> {
  if (!ids.length) return []

  const fields = [
    "id",
    "title",
    "handle",
    "subtitle",
    "metadata",
    "material",
    "created_at",
    "discountable",
    "collection.title",
    "collection.handle",
    "type.value",
    "type.name",
    "categories.name",
    "categories.handle",
    "tags.value",
    "images.url",
    "images.rank",
    "options.id",
    "options.title",
    "variants.id",
    "variants.manage_inventory",
    "variants.allow_backorder",
    "variants.options.value",
    "variants.options.option_id",
    ...(currencyCode
      ? [
          "variants.calculated_price.calculated_amount",
          "variants.calculated_price.original_amount",
          "variants.calculated_price.currency_code",
        ]
      : []),
  ]

  const { data: products } = await query.graph({
    entity: "product",
    fields,
    filters: { id: ids },
    ...(currencyCode && {
      context: {
        variants: {
          calculated_price: QueryContext({
            region_id: regionId,
            currency_code: currencyCode,
          }),
        },
      },
    }),
  })

  return products as P[]
}

/* ------------------------------------------------------------------ */
/*  Slim product transform for API response                            */
/* ------------------------------------------------------------------ */

function slimProduct(product: P, currencyCode?: string) {
  // Build flat options: { title, values[] } from product options + variant options
  const optionMap = new Map<string, { title: string; values: Set<string> }>()
  for (const opt of product.options ?? []) {
    optionMap.set(opt.id, { title: opt.title, values: new Set() })
  }
  for (const variant of product.variants ?? []) {
    for (const ov of variant.options ?? []) {
      const entry = optionMap.get(ov.option_id)
      if (entry && ov.value) entry.values.add(ov.value)
    }
  }

  // Find lowest calculated price across all variants
  let price: {
    calculated_amount: number
    original_amount: number
    currency_code: string
  } | null = null
  let variantId: string | null = null
  let inStock = false
  for (const v of product.variants ?? []) {
    const cp = v.calculated_price
    if (cp?.calculated_amount != null) {
      if (!price || cp.calculated_amount < price.calculated_amount) {
        price = {
          calculated_amount: cp.calculated_amount,
          original_amount: cp.original_amount ?? cp.calculated_amount,
          currency_code: cp.currency_code ?? currencyCode ?? "",
        }
        variantId = v.id ?? null
      }
    }

    if (v.id) {
      // Exact stock levels are enforced by Medusa when adding to cart.
      inStock = true
    }
  }

  return {
    id: product.id,
    title: product.title ?? "",
    handle: product.handle ?? "",
    subtitle: product.subtitle ?? null,
    metadata: product.metadata ?? null,
    material: product.material ?? null,
    discountable: product.discountable === true,
    collection: product.collection
      ? {
          title: product.collection.title ?? null,
          handle: product.collection.handle ?? null,
        }
      : null,
    type: product.type
      ? {
          value: product.type.value ?? null,
          name: product.type.name ?? null,
        }
      : null,
    created_at: product.created_at,
    categories: (product.categories ?? []).map((c: any) => ({
      name: c.name,
      handle: c.handle,
    })),
    images: (product.images ?? [])
      .sort((a: any, b: any) => (a.rank ?? 0) - (b.rank ?? 0))
      .map((img: any) => ({ url: img.url, rank: img.rank ?? 0 })),
    options: [...optionMap.values()].map(({ title, values }) => ({
      title,
      values: [...values],
    })),
    price,
    variant_id: variantId ?? product.variants?.[0]?.id ?? null,
    in_stock: inStock,
  }
}

/* ------------------------------------------------------------------ */
/*  Category name lookup (cached per request)                          */
/* ------------------------------------------------------------------ */

async function buildCategoryNameMap(
  query: any
): Promise<Map<string, string>> {
  const map = new Map<string, string>()
  try {
    const { data: categories } = await query.graph({
      entity: "product_category",
      fields: ["handle", "name"],
    })
    for (const cat of categories ?? []) {
      if (cat.handle && cat.name) {
        map.set(cat.handle.toLowerCase(), cat.name)
      }
    }
  } catch {
    // Non-critical — facets will show handle as name
  }
  return map
}

/* ------------------------------------------------------------------ */
/*  PostgreSQL fallback (original in-memory filtering)                 */
/* ------------------------------------------------------------------ */

const matchers = {
  category: (p: P, handles: string[]) =>
    !handles.length ||
    (p.categories ?? []).some((c: any) =>
      handles.includes(c.handle?.toLowerCase())
    ),
  dynamic: (p: P, filterValues: ActiveFilterValues) =>
    getFacetableFilterDefinitions().every((definition) => {
      const activeValues = filterValues[definition.key] ?? []
      if (!activeValues.length) return true
      const productValues = extractFilterValues(p, definition)
      return productValues.some((value) => activeValues.includes(value))
    }),
  q: (p: P, q: string) => {
    if (!q) return true
    const lc = q.toLowerCase()
    return extractCoreSearchTerms(p).some((term) =>
      term.toLowerCase().includes(lc)
    )
  },
}

type GroupKey = "category" | "dynamic" | "q"
const groupToFilter: Record<GroupKey, (p: P, f: ActiveFilters) => boolean> = {
  category: (p, f) => matchers.category(p, f.categoryHandles),
  dynamic: (p, f) => matchers.dynamic(p, f.filterValues),
  q: (p, f) => matchers.q(p, f.q),
}
const ALL_GROUPS = Object.keys(groupToFilter) as GroupKey[]

function applyAll(products: P[], filters: ActiveFilters): P[] {
  return products.filter((p) =>
    ALL_GROUPS.every((g) => groupToFilter[g](p, filters))
  )
}

function applyAllExcept(
  products: P[],
  filters: ActiveFilters,
  exclude: GroupKey
): P[] {
  return products.filter((p) =>
    ALL_GROUPS.every((g) => g === exclude || groupToFilter[g](p, filters))
  )
}

function applyAllExceptFilterKey(
  products: P[],
  filters: ActiveFilters,
  filterKey: string
): P[] {
  const nextFilters: ActiveFilters = {
    ...filters,
    filterValues: { ...filters.filterValues },
  }
  delete nextFilters.filterValues[filterKey]
  return applyAll(products, nextFilters)
}

function computeFacetsFallback(baseProducts: P[], filters: ActiveFilters) {
  const forCats = applyAllExcept(baseProducts, filters, "category")
  const catMap = new Map<
    string,
    { handle: string; name: string; count: number }
  >()
  for (const p of forCats) {
    for (const c of p.categories ?? []) {
      const entry = catMap.get(c.handle)
      if (entry) entry.count++
      else catMap.set(c.handle, { handle: c.handle, name: c.name, count: 1 })
    }
  }

  const facetDistribution: Record<string, Record<string, number>> = {
    category_handles: Object.fromEntries(
      [...catMap.values()].map((category) => [category.handle, category.count])
    ),
  }

  for (const definition of getFacetableFilterDefinitions()) {
    const map = new Map<string, number>()
    const productsForFacet = applyAllExceptFilterKey(
      baseProducts,
      filters,
      definition.key
    )

    for (const product of productsForFacet) {
      for (const value of extractFilterValues(product, definition)) {
        map.set(value, (map.get(value) ?? 0) + 1)
      }
    }

    facetDistribution[toFilterAttribute(definition.key)] = Object.fromEntries(map)
  }

  return facetDistribution
}

function sortProductsFallback(products: P[], sort: string): P[] {
  const out = [...products]
  switch (sort) {
    case "price_asc":
      return out.sort((a, b) => lowestPrice(a) - lowestPrice(b))
    case "price_desc":
      return out.sort((a, b) => lowestPrice(b) - lowestPrice(a))
    case "bestselling":
      // Without metadata ranking, use newest as the deterministic fallback.
      return out.sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      )
    case "newest":
    default:
      return out.sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      )
  }
}

async function fallbackPostgresSearch(
  query: any,
  filters: ActiveFilters,
  sort: string,
  limit: number,
  offset: number,
  regionId: string | undefined,
  currencyCode: string | undefined
): Promise<{
  products: any[]
  count: number
  limit: number
  offset: number
  facets: any
  filters: any
}> {
  // Broader fields needed for in-memory filtering and core-field text search.
  const fields = [
    "id",
    "title",
    "handle",
    "subtitle",
    "description",
    "metadata",
    "material",
    "created_at",
    "discountable",
    "collection.title",
    "collection.handle",
    "type.value",
    "type.name",
    "categories.name",
    "categories.handle",
    "tags.value",
    "images.url",
    "images.rank",
    "options.id",
    "options.title",
    "variants.id",
    "variants.manage_inventory",
    "variants.allow_backorder",
    "variants.options.value",
    "variants.options.option_id",
    "variants.options.option.title",
    ...(currencyCode
      ? [
          "variants.calculated_price.calculated_amount",
          "variants.calculated_price.original_amount",
          "variants.calculated_price.currency_code",
        ]
      : []),
  ]

  const { data: allProducts } = await query.graph({
    entity: "product",
    fields,
    filters: { status: "published" },
    ...(currencyCode && {
      context: {
        variants: {
          calculated_price: QueryContext({
            region_id: regionId,
            currency_code: currencyCode,
          }),
        },
      },
    }),
  })

  const filtered = applyAll(allProducts as P[], filters)
  const facetDistribution = computeFacetsFallback(allProducts as P[], filters)
  const categoryNameMap = await buildCategoryNameMap(query)
  const facets = buildFacetResponse(
    facetDistribution,
    categoryNameMap,
    filters.filterValues
  )
  const sorted = sortProductsFallback(filtered, sort)
  const page = sorted.slice(offset, offset + limit)

  // Slim the paginated results for the response
  return {
    products: page.map((p) => slimProduct(p, currencyCode)),
    count: sorted.length,
    limit,
    offset,
    facets,
    filters: facets.filters,
  }
}

/* ------------------------------------------------------------------ */
/*  GET /store/products/filtered                                       */
/* ------------------------------------------------------------------ */

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const routeStarted = process.hrtime.bigint()
  try {
    const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
    const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)

    // --- parse query parameters ------------------------------------
    const filters: ActiveFilters = {
      categoryHandles: param(req.query, "category_handle").map((v) =>
        v.toLowerCase()
      ),
      filterValues: parseDynamicFilterParams(req.query),
      q: ((req.query.q as string) ?? "").trim(),
    }

    const sort = (req.query.sort as string) || "newest"
    const limit = Math.min(parseInt(req.query.limit as string) || 24, 100)
    const offset = Math.max(parseInt(req.query.offset as string) || 0, 0)
    const regionId = req.query.region_id as string | undefined

    // --- resolve region → currency_code ----------------------------
    const { currencyCode } = await resolveRegionCurrency(query, regionId)

    // --- try Meilisearch path --------------------------------------
    let meilisearchService: MeilisearchModuleService | null = null
    try {
      meilisearchService = req.scope.resolve("meilisearch")
      if (meilisearchService && !(await meilisearchService.getHealth())) {
        logger.warn("[filtered-products] Meilisearch unhealthy, falling back to PostgreSQL")
        meilisearchService = null
      }
    } catch {
      meilisearchService = null
    }

    // --- FALLBACK: PostgreSQL path ---------------------------------
    if (!meilisearchService) {
      const fallbackStarted = process.hrtime.bigint()
      const result = await fallbackPostgresSearch(
        query,
        filters,
        sort,
        limit,
        offset,
        regionId,
        currencyCode
      )
      logger.info(
        JSON.stringify({
          event: "filtered_products_timing",
          path: "postgres_fallback",
          duration_ms: Math.round(Number(process.hrtime.bigint() - fallbackStarted) / 1_000_000),
          total_duration_ms: Math.round(Number(process.hrtime.bigint() - routeStarted) / 1_000_000),
          product_count: result.products.length,
          total_count: result.count,
        })
      )
      res.json(result)
      return
    }

    // --- MEILISEARCH PATH ------------------------------------------
    const isPriceSort = sort === "price_asc" || sort === "price_desc"

    // Main search query
    const searchStarted = process.hrtime.bigint()
    const mainResult = await meilisearchService.search({
      q: filters.q,
      categoryHandles: filters.categoryHandles,
      filterValues: filters.filterValues,
      sort: isPriceSort ? "newest" : sort,
      // For price sort we need all matching IDs to sort by calculated price
      limit: isPriceSort ? 1000 : limit,
      offset: isPriceSort ? 0 : offset,
    })
    const searchDurationMs = Math.round(Number(process.hrtime.bigint() - searchStarted) / 1_000_000)

    // Disjunctive facet queries (parallel) — only for active filters
    const baseSearchFilters = {
      q: filters.q,
      categoryHandles: filters.categoryHandles,
      filterValues: filters.filterValues,
    }

    const activeFilterKeys = Object.keys(filters.filterValues)
    const facetsStarted = process.hrtime.bigint()
    const [catFacets, dynamicFacetResults, categoryNameMap] =
      await Promise.all([
        filters.categoryHandles.length
          ? (() => {
              const nextFilterValues = { ...filters.filterValues }
              delete nextFilterValues.category
              return meilisearchService.searchForFacets({
                ...baseSearchFilters,
                categoryHandles: [],
                filterValues: nextFilterValues,
              })
            })()
          : null,
        Promise.all(
          activeFilterKeys.map(async (key) => {
            const nextFilterValues = { ...filters.filterValues }
            delete nextFilterValues[key]
            const facets = await meilisearchService.searchForFacets({
              ...baseSearchFilters,
              filterValues: nextFilterValues,
            })
            return { key, facets }
          })
        ),
        buildCategoryNameMap(query),
      ])
    const facetsDurationMs = Math.round(Number(process.hrtime.bigint() - facetsStarted) / 1_000_000)

    const facetDistribution = { ...mainResult.facetDistribution }
    if (catFacets?.category_handles) {
      facetDistribution.category_handles = catFacets.category_handles
    }
    for (const result of dynamicFacetResults) {
      const attribute = toFilterAttribute(result.key)
      if (result.facets[attribute]) {
        facetDistribution[attribute] = result.facets[attribute]
      }
    }

    const facets = buildFacetResponse(
      facetDistribution,
      categoryNameMap,
      filters.filterValues
    )

    // Get product IDs from hits
    const hitIds = mainResult.hits.map((h) => h.id)
    let totalCount = mainResult.totalHits

    // Fetch full product data with calculated prices
    const hydrationStarted = process.hrtime.bigint()
    let products = await fetchProductsByIds(
      query,
      hitIds,
      regionId,
      currencyCode
    )
    const hydrationDurationMs = Math.round(Number(process.hrtime.bigint() - hydrationStarted) / 1_000_000)

    // Preserve Meilisearch ordering for non-price sorts
    if (!isPriceSort) {
      const idOrder = new Map(hitIds.map((id, i) => [id, i]))
      products.sort(
        (a, b) => (idOrder.get(a.id) ?? 0) - (idOrder.get(b.id) ?? 0)
      )
    }

    // For price sorts: sort by calculated price, then paginate
    if (isPriceSort) {
      products = sortByPrice(
        products,
        sort === "price_asc" ? "asc" : "desc"
      )
      totalCount = products.length
      products = products.slice(offset, offset + limit)
    }

    const slimProducts = products.map((p) => slimProduct(p, currencyCode))

    logger.info(
      JSON.stringify({
        event: "filtered_products_timing",
        path: "meilisearch",
        meilisearch_processing_ms: mainResult.processingTimeMs,
        search_duration_ms: searchDurationMs,
        facets_duration_ms: facetsDurationMs,
        hydration_duration_ms: hydrationDurationMs,
        total_duration_ms: Math.round(Number(process.hrtime.bigint() - routeStarted) / 1_000_000),
        product_count: slimProducts.length,
        total_count: totalCount,
      })
    )

    res.json({
      products: slimProducts,
      count: totalCount,
      limit,
      offset,
      facets,
      filters: facets.filters,
    })
  } catch (error: any) {
    console.error("[filtered-products]", error)
    res.status(500).json({
      message: "Failed to fetch filtered products",
      error: error.message,
    })
  }
}
