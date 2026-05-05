import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import type MeilisearchModuleService from "../../../../modules/meilisearch/service"
import type { MeilisearchProductDocument } from "../../../../modules/meilisearch/types"

type ProductSuggestion = {
  id: string
  title: string
  handle: string
  thumbnail?: string | null
  href: string
}

type TaxonomySuggestion = {
  label: string
  handle: string
  href: string
  count: number
}

function parsePositiveInteger(value: unknown, fallback: number, max: number) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 1) {
    return fallback
  }

  return Math.min(Math.floor(parsed), max)
}

function includesQuery(value: unknown, query: string) {
  return String(value ?? "").toLowerCase().includes(query)
}

function pushTaxonomy(
  map: Map<string, TaxonomySuggestion>,
  handle: unknown,
  label: unknown,
  hrefPrefix: string
) {
  if (!handle) {
    return
  }

  const key = String(handle).toLowerCase()
  const existing = map.get(key)

  if (existing) {
    existing.count += 1
    return
  }

  map.set(key, {
    label: String(label || handle),
    handle: String(handle),
    href: `${hrefPrefix}/${handle}`,
    count: 1,
  })
}

function limitTaxonomy(
  values: Iterable<TaxonomySuggestion>,
  limit: number
): TaxonomySuggestion[] {
  return [...values]
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit)
}

function meiliProducts(hits: MeilisearchProductDocument[]): ProductSuggestion[] {
  return hits.map((hit) => ({
    id: hit.id,
    title: hit.title,
    handle: hit.handle,
    thumbnail: hit.thumbnail ?? hit.images?.[0]?.url ?? null,
    href: `/products/${hit.handle}`,
  }))
}

function meiliTaxonomy(
  hits: MeilisearchProductDocument[],
  taxonomyLimit: number
) {
  const categories = new Map<string, TaxonomySuggestion>()
  const collections = new Map<string, TaxonomySuggestion>()

  for (const hit of hits) {
    hit.category_handles.forEach((handle, index) => {
      pushTaxonomy(categories, handle, hit.category_names[index] ?? handle, "/categories")
    })

    pushTaxonomy(
      collections,
      hit.collection_handle,
      hit.collection_title ?? hit.collection_handle,
      "/collections"
    )
  }

  return {
    categories: limitTaxonomy(categories.values(), taxonomyLimit),
    collections: limitTaxonomy(collections.values(), taxonomyLimit),
  }
}

function fallbackProducts(products: any[], query: string, limit: number) {
  return products
    .filter((product) =>
      [
        product.title,
        product.subtitle,
        product.handle,
        product.collection?.title,
        product.collection?.handle,
        ...(product.categories ?? []).flatMap((category: any) => [
          category.name,
          category.handle,
        ]),
      ].some((value) => includesQuery(value, query))
    )
    .slice(0, limit)
}

function fallbackTaxonomy(products: any[], taxonomyLimit: number) {
  const categories = new Map<string, TaxonomySuggestion>()
  const collections = new Map<string, TaxonomySuggestion>()

  for (const product of products) {
    for (const category of product.categories ?? []) {
      pushTaxonomy(categories, category.handle, category.name, "/categories")
    }

    pushTaxonomy(
      collections,
      product.collection?.handle,
      product.collection?.title ?? product.collection?.handle,
      "/collections"
    )
  }

  return {
    categories: limitTaxonomy(categories.values(), taxonomyLimit),
    collections: limitTaxonomy(collections.values(), taxonomyLimit),
  }
}

async function postgresFallback(
  query: any,
  q: string,
  productLimit: number,
  taxonomyLimit: number
) {
  const { data: products } = await query.graph({
    entity: "product",
    fields: [
      "id",
      "title",
      "subtitle",
      "handle",
      "thumbnail",
      "status",
      "categories.name",
      "categories.handle",
      "collection.title",
      "collection.handle",
    ],
    filters: { status: "published" },
    pagination: { skip: 0, take: 500 },
  })

  const matched = fallbackProducts(products ?? [], q, productLimit)
  const taxonomy = fallbackTaxonomy(matched, taxonomyLimit)

  return {
    products: matched.map((product: any) => ({
      id: product.id,
      title: product.title,
      handle: product.handle,
      thumbnail: product.thumbnail ?? null,
      href: `/products/${product.handle}`,
    })),
    ...taxonomy,
  }
}

/**
 * Storefront autocomplete endpoint.
 *
 * Uses Meilisearch when configured and healthy, then falls back to Medusa query
 * data so the FE can depend on one suggestions contract.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const q = String(req.query.q ?? "").trim()
  const productLimit = parsePositiveInteger(req.query.limit, 8, 20)
  const taxonomyLimit = parsePositiveInteger(req.query.taxonomy_limit, 6, 20)

  if (q.length < 2) {
    return res.json({
      query: q,
      products: [],
      categories: [],
      collections: [],
      source: "empty",
    })
  }

  const normalizedQuery = q.toLowerCase()
  let meilisearchService: MeilisearchModuleService | undefined

  try {
    meilisearchService = req.scope.resolve("meilisearch")
  } catch {
    meilisearchService = undefined
  }

  if (meilisearchService) {
    try {
      const healthy = await meilisearchService.getHealth()
      if (healthy) {
        const result = await meilisearchService.search({
          q,
          limit: productLimit,
          offset: 0,
          sort: "relevance",
        })
        const taxonomy = meiliTaxonomy(result.hits, taxonomyLimit)

        return res.json({
          query: q,
          products: meiliProducts(result.hits),
          ...taxonomy,
          source: "meilisearch",
        })
      }
    } catch {
      // Fall back to PostgreSQL below.
    }
  }

  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const fallback = await postgresFallback(
    query,
    normalizedQuery,
    productLimit,
    taxonomyLimit
  )

  return res.json({
    query: q,
    ...fallback,
    source: "postgres",
  })
}

