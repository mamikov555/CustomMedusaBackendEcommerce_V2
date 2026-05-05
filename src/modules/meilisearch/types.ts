export interface MeilisearchModuleOptions {
  host: string
  apiKey: string
  publicHost?: string // public URL for FE direct access (defaults to host)
  productIndexName?: string // defaults to "products"
  requestTimeout?: number // ms, defaults to 5000
  healthCheckInterval?: number // ms, defaults to 30000
}

export interface MeilisearchProductDocument {
  id: string
  title: string
  description: string | null
  handle: string
  subtitle: string | null
  status: string
  created_at: string
  thumbnail: string | null
  images: { url: string; rank: number }[]
  category_handles: string[]
  category_names: string[]
  core_filters: Record<string, string[]>
  material: string | null
  variant_titles: string[]
  variant_skus: string[]
  option_values: string[]
  discountable: boolean
  bestseller_rank: number | null
  core_search_terms: string[]
  tags: string[]
  collection_title: string | null
  collection_handle: string | null
  product_type: string | null
  // Legacy option aliases kept for existing clients while the template moves to core_filters.
  colors: string[]
  sizes: string[]
}

export interface SearchFilters {
  q?: string
  categoryHandles?: string[]
  filterValues?: Record<string, string[]>
  sort?: string
  limit?: number
  offset?: number
}

export interface SearchResult {
  hits: MeilisearchProductDocument[]
  totalHits: number
  facetDistribution: Record<string, Record<string, number>>
  processingTimeMs: number
}
