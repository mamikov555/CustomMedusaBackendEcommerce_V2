import type { MeilisearchProductDocument } from "./types"
import {
  buildProductFilterValues,
  extractCoreSearchTerms,
} from "../../lib/storefront-filters"

type P = Record<string, any>

export function transformProduct(product: P): MeilisearchProductDocument {
  // Extract category data
  const category_handles = (product.categories ?? []).map(
    (c: any) => (c.handle as string)?.toLowerCase() ?? ""
  )
  const category_names = (product.categories ?? []).map(
    (c: any) => (c.name as string) ?? ""
  )

  // Build option-id → lowercased title map
  const optionTitleMap = new Map<string, string>()
  for (const opt of product.options ?? []) {
    optionTitleMap.set(opt.id, (opt.title as string)?.toLowerCase() ?? "")
  }

  // Extract deduplicated colors and sizes from variant options
  const colorsSet = new Set<string>()
  const sizesSet = new Set<string>()
  for (const variant of product.variants ?? []) {
    for (const ov of variant.options ?? []) {
      const title =
        optionTitleMap.get(ov.option_id) ?? ov.option?.title?.toLowerCase()
      if (title === "color" && ov.value) {
        colorsSet.add((ov.value as string).toLowerCase())
      }
      if (title === "size" && ov.value) {
        sizesSet.add((ov.value as string).toUpperCase())
      }
    }
  }

  // Extract images sorted by rank (keep first 3 for card rendering)
  const images = (product.images ?? [])
    .sort((a: any, b: any) => (a.rank ?? 0) - (b.rank ?? 0))
    .slice(0, 3)
    .map((img: any) => ({ url: img.url as string, rank: (img.rank ?? 0) as number }))

  const core_filters = buildProductFilterValues(product)
  const variant_titles = (product.variants ?? [])
    .map((variant: any) => variant.title)
    .filter(Boolean)
  const variant_skus = (product.variants ?? [])
    .map((variant: any) => variant.sku)
    .filter(Boolean)
  const option_values = (product.variants ?? [])
    .flatMap((variant: any) =>
      (variant.options ?? []).map((optionValue: any) => optionValue.value)
    )
    .filter(Boolean)

  return {
    id: product.id,
    title: product.title ?? "",
    description: product.description ?? null,
    handle: product.handle ?? "",
    subtitle: product.subtitle ?? null,
    status: product.status,
    created_at: product.created_at,
    thumbnail: product.thumbnail ?? null,
    images,
    category_handles,
    category_names,
    core_filters,
    material: product.material ?? null,
    variant_titles,
    variant_skus,
    option_values,
    discountable: product.discountable === true,
    bestseller_rank: null,
    core_search_terms: extractCoreSearchTerms(product),
    tags: (product.tags ?? []).map((t: any) => t.value ?? ""),
    collection_title: product.collection?.title ?? null,
    collection_handle: product.collection?.handle ?? null,
    product_type: product.type?.value ?? product.type?.name ?? null,
    colors: [...colorsSet],
    sizes: [...sizesSet],
  }
}
