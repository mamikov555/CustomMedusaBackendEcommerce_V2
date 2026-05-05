type P = Record<string, any>

export type FilterSource =
  | "option"
  | "variant_title"
  | "category"
  | "tag"
  | "collection"
  | "material"
  | "product_type"
  | "discountable"

export type FilterUiType = "checkbox" | "radio" | "range" | "toggle" | "color"

export interface StorefrontFilterDefinition {
  key: string
  label: string
  source: FilterSource
  type: FilterUiType
  multi: boolean
  facetable: boolean
  searchable?: boolean
  sortOrder: number
  optionTitle?: string
  profileKeys?: string[]
}

export interface StorefrontFilterOption {
  value: string
  label: string
  count: number
  hex?: string
  selected?: boolean
}

export interface StorefrontFilterResponse {
  key: string
  label: string
  type: FilterUiType
  multi: boolean
  options: StorefrontFilterOption[]
}

export type ActiveFilterValues = Record<string, string[]>

export const RESERVED_FILTER_QUERY_PARAMS = new Set([
  "q",
  "sort",
  "limit",
  "offset",
  "region_id",
  "currency_code",
])

const FILTER_QUERY_ALIASES: Record<string, string[]> = {
  category: ["category_handle"],
  collection: ["collection_handle"],
}

const COLOR_HEX: Record<string, string> = {
  white: "#ffffff",
  black: "#000000",
  navy: "#1e3a5f",
  "light-blue": "#b3d4fc",
  "light blue": "#b3d4fc",
  blue: "#2563eb",
  red: "#dc2626",
  green: "#16a34a",
  grey: "#6b7280",
  gray: "#6b7280",
  pink: "#ec4899",
  beige: "#d4a574",
  cream: "#fffdd0",
  khaki: "#c3b091",
  brown: "#92400e",
  charcoal: "#374151",
  burgundy: "#881337",
  olive: "#65a30d",
  teal: "#0d9488",
  coral: "#f97316",
  lavender: "#a78bfa",
  ivory: "#fffff0",
}

export const STOREFRONT_FILTER_DEFINITIONS: StorefrontFilterDefinition[] = [
  {
    key: "category",
    label: "Category",
    source: "category",
    type: "checkbox",
    multi: true,
    facetable: true,
    searchable: true,
    sortOrder: 10,
    profileKeys: ["global"],
  },
  {
    key: "collection",
    label: "Collection",
    source: "collection",
    type: "checkbox",
    multi: true,
    facetable: true,
    searchable: true,
    sortOrder: 20,
    profileKeys: ["global"],
  },
  {
    key: "tag",
    label: "Tags",
    source: "tag",
    type: "checkbox",
    multi: true,
    facetable: true,
    searchable: true,
    sortOrder: 30,
    profileKeys: ["global"],
  },
  {
    key: "product_type",
    label: "Product type",
    source: "product_type",
    type: "checkbox",
    multi: true,
    facetable: true,
    searchable: true,
    sortOrder: 40,
    profileKeys: ["global"],
  },
  {
    key: "material",
    label: "Material",
    source: "material",
    type: "checkbox",
    multi: true,
    facetable: true,
    searchable: true,
    sortOrder: 50,
    profileKeys: ["global"],
  },
  {
    key: "discountable",
    label: "Discountable",
    source: "discountable",
    type: "toggle",
    multi: false,
    facetable: true,
    sortOrder: 60,
    profileKeys: ["global"],
  },
  {
    key: "unit",
    label: "Unit",
    source: "option",
    optionTitle: "unit",
    type: "checkbox",
    multi: true,
    facetable: true,
    searchable: true,
    sortOrder: 100,
    profileKeys: ["global", "grocery"],
  },
  {
    key: "size",
    label: "Size",
    source: "option",
    optionTitle: "size",
    type: "checkbox",
    multi: true,
    facetable: true,
    searchable: true,
    sortOrder: 110,
    profileKeys: ["fashion"],
  },
  {
    key: "color",
    label: "Color",
    source: "option",
    optionTitle: "color",
    type: "color",
    multi: true,
    facetable: true,
    searchable: true,
    sortOrder: 120,
    profileKeys: ["fashion"],
  },
  {
    key: "variant_title",
    label: "Variant",
    source: "variant_title",
    type: "checkbox",
    multi: true,
    facetable: true,
    searchable: true,
    sortOrder: 130,
    profileKeys: ["global"],
  },
]

export function getFilterDefinitions(): StorefrontFilterDefinition[] {
  return [...STOREFRONT_FILTER_DEFINITIONS].sort(
    (a, b) => a.sortOrder - b.sortOrder
  )
}

export function getFacetableFilterDefinitions(): StorefrontFilterDefinition[] {
  return getFilterDefinitions().filter((definition) => definition.facetable)
}

export function toFilterAttribute(key: string): string {
  return `core_filters.${key}`
}

export function normalizeFilterValue(value: unknown): string | null {
  if (value === null || value === undefined) {
    return null
  }

  const normalized = String(value)
    .trim()
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")

  return normalized || null
}

export function labelFromValue(value: string): string {
  return value
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase())
}

function toValueArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map(normalizeFilterValue).filter(Boolean) as string[]
  }

  const normalized = normalizeFilterValue(value)
  return normalized ? [normalized] : []
}

function optionValues(product: P, optionTitle: string): string[] {
  const optionMap = new Map<string, string>()
  for (const option of product.options ?? []) {
    if (option.id && option.title) {
      optionMap.set(option.id, String(option.title).toLowerCase())
    }
  }

  const values = new Set<string>()
  for (const variant of product.variants ?? []) {
    for (const optionValue of variant.options ?? []) {
      const title =
        optionMap.get(optionValue.option_id) ??
        optionValue.option?.title?.toLowerCase()

      if (title === optionTitle.toLowerCase()) {
        const normalized = normalizeFilterValue(optionValue.value)
        if (normalized) {
          values.add(normalized)
        }
      }
    }
  }

  return [...values]
}

export function extractFilterValues(
  product: P,
  definition: StorefrontFilterDefinition
): string[] {
  switch (definition.source) {
    case "option":
      return definition.optionTitle
        ? optionValues(product, definition.optionTitle)
        : []
    case "variant_title":
      return (product.variants ?? [])
        .map((variant: any) => normalizeFilterValue(variant.title))
        .filter(Boolean) as string[]
    case "category":
      return (product.categories ?? [])
        .map((category: any) => normalizeFilterValue(category.handle))
        .filter(Boolean) as string[]
    case "tag":
      return (product.tags ?? [])
        .map((tag: any) => normalizeFilterValue(tag.value))
        .filter(Boolean) as string[]
    case "collection":
      return toValueArray(product.collection?.handle ?? product.collection?.title)
    case "material":
      return toValueArray(product.material)
    case "product_type":
      return toValueArray(product.type?.value ?? product.type?.name)
    case "discountable":
      return product.discountable === true ? ["true"] : []
    default:
      return []
  }
}

export function buildProductFilterValues(product: P): Record<string, string[]> {
  const output: Record<string, string[]> = {}
  for (const definition of getFacetableFilterDefinitions()) {
    const values = extractFilterValues(product, definition)
    if (values.length) {
      output[definition.key] = values
    }
  }

  return output
}

export function extractCoreSearchTerms(product: P): string[] {
  const terms = [
    product.title,
    product.subtitle,
    product.description,
    product.handle,
    product.material,
    product.collection?.title,
    product.collection?.handle,
    product.type?.value,
    product.type?.name,
    ...(product.categories ?? []).map((category: any) => category.name),
    ...(product.categories ?? []).map((category: any) => category.handle),
    ...(product.tags ?? []).map((tag: any) => tag.value),
    ...(product.options ?? []).map((option: any) => option.title),
    ...(product.variants ?? []).map((variant: any) => variant.title),
    ...(product.variants ?? []).map((variant: any) => variant.sku),
  ]

  for (const variant of product.variants ?? []) {
    for (const optionValue of variant.options ?? []) {
      terms.push(optionValue.value)
    }
  }

  return terms
    .filter((term): term is string => typeof term === "string")
    .map((term) => term.trim())
    .filter(Boolean)
}

export function buildStorefrontFilters(
  facetDistribution: Record<string, Record<string, number>>,
  activeFilters: ActiveFilterValues
): StorefrontFilterResponse[] {
  return getFacetableFilterDefinitions()
    .map((definition) => {
      const distribution = facetDistribution[toFilterAttribute(definition.key)] ?? {}
      const selected = new Set(activeFilters[definition.key] ?? [])
      const options = Object.entries(distribution)
        .map(([value, count]) => ({
          value,
          label: labelFromValue(value),
          count,
          selected: selected.has(value),
          ...(definition.type === "color" && COLOR_HEX[value]
            ? { hex: COLOR_HEX[value] }
            : {}),
        }))
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))

      return {
        key: definition.key,
        label: definition.label,
        type: definition.type,
        multi: definition.multi,
        options,
      }
    })
    .filter((filter) => filter.options.length > 0)
}

export function parseDynamicFilterParams(
  query: Record<string, any>
): ActiveFilterValues {
  const knownKeys = new Set(getFacetableFilterDefinitions().map((d) => d.key))
  const active: ActiveFilterValues = {}

  for (const key of knownKeys) {
    const aliases = FILTER_QUERY_ALIASES[key] ?? []
    const rawValues = [
      query[key],
      query[`${key}[]`],
      ...aliases.flatMap((alias) => [query[alias], query[`${alias}[]`]]),
    ].filter(Boolean)
    const values = rawValues.flatMap((raw) => (Array.isArray(raw) ? raw : [raw]))
    const normalized = values.map(normalizeFilterValue).filter(Boolean) as string[]
    if (normalized.length) {
      active[key] = normalized
    }
  }

  return active
}

