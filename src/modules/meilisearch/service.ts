// @ts-expect-error -- meilisearch is ESM-only but works at runtime via Medusa's bundler
import { Meilisearch } from "meilisearch"
import type {
  MeilisearchModuleOptions,
  MeilisearchProductDocument,
  SearchFilters,
  SearchResult,
} from "./types"
import {
  getFacetableFilterDefinitions,
  toFilterAttribute,
} from "../../lib/storefront-filters"

const DEFAULTS = {
  productIndexName: "products",
  requestTimeout: 5000,
  healthCheckInterval: 30_000,
}

const WAIT_OPTS = { timeout: 60_000, interval: 100 }

export default class MeilisearchModuleService {
  private client: InstanceType<typeof Meilisearch>
  private indexName: string
  private publicHost: string
  private options: Required<MeilisearchModuleOptions>
  private configured = false
  private configuring: Promise<void> | null = null
  private healthCache = { healthy: false, checkedAt: 0 }
  private cachedSearchKey: { host: string; apiKey: string; indexName: string } | null = null

  constructor(_: any, options: MeilisearchModuleOptions) {
    this.options = {
      publicHost: options.host, // fallback to internal host
      productIndexName: DEFAULTS.productIndexName,
      requestTimeout: DEFAULTS.requestTimeout,
      healthCheckInterval: DEFAULTS.healthCheckInterval,
      ...options,
    }
    this.indexName = this.options.productIndexName
    this.publicHost = this.options.publicHost
    this.client = new Meilisearch({
      host: this.options.host,
      apiKey: this.options.apiKey,
    })
  }

  /* ------------------------------------------------------------------ */
  /*  Health                                                             */
  /* ------------------------------------------------------------------ */

  async getHealth(): Promise<boolean> {
    const now = Date.now()
    if (now - this.healthCache.checkedAt < this.options.healthCheckInterval) {
      return this.healthCache.healthy
    }
    try {
      const health = await this.client.health()
      this.healthCache = {
        healthy: health.status === "available",
        checkedAt: now,
      }
    } catch {
      this.healthCache = { healthy: false, checkedAt: now }
    }
    return this.healthCache.healthy
  }

  async getDocumentCount(): Promise<number> {
    try {
      const stats = await this.client.index(this.indexName).getStats()
      return stats.numberOfDocuments
    } catch {
      return -1
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Index configuration                                               */
  /* ------------------------------------------------------------------ */

  private async ensureConfigured(): Promise<void> {
    if (this.configured) return
    if (!this.configuring) {
      this.configuring = this.configureIndex()
        .then(() => {
          this.configured = true
        })
        .catch(() => {
          // Will retry on next call
        })
        .finally(() => {
          this.configuring = null
        })
    }
    await this.configuring
  }

  private async configureIndex(): Promise<void> {
    try {
      await this.client
        .createIndex(this.indexName, { primaryKey: "id" })
        .waitTask(WAIT_OPTS)
    } catch {
      // Index already exists — fine
    }

    await this.applyIndexSettings(this.indexName)
  }

  private async applyIndexSettings(indexName: string): Promise<void> {
    const dynamicFilterAttributes = getFacetableFilterDefinitions().map((definition) =>
      toFilterAttribute(definition.key)
    )

    await this.client
      .index(indexName)
      .updateSettings({
        filterableAttributes: [
          "category_handles",
          "tags",
          "material",
          "variant_titles",
          "option_values",
          "discountable",
          ...dynamicFilterAttributes,
          // Legacy fields kept for existing storefronts until they migrate.
          "colors",
          "sizes",
          "status",
        ],
        // Only fields worth text-searching — fewer = faster queries
        searchableAttributes: [
          "title",
          "subtitle",
          "description",
          "handle",
          "material",
          "category_names",
          "tags",
          "collection_title",
          "collection_handle",
          "product_type",
          "variant_titles",
          "variant_skus",
          "option_values",
          "core_search_terms",
        ],
        sortableAttributes: ["created_at", "bestseller_rank"],
        // Only return fields the FE card needs — cuts payload ~85%
        displayedAttributes: [
          "id",
          "title",
          "handle",
          "subtitle",
          "thumbnail",
          "images",
          "created_at",
          "category_handles",
          "category_names",
          "core_filters",
          "material",
          "variant_titles",
          "variant_skus",
          "option_values",
          "discountable",
          "core_search_terms",
          "tags",
          "collection_title",
          "collection_handle",
          "product_type",
          "colors",
          "sizes",
          "bestseller_rank",
        ],
      })
      .waitTask(WAIT_OPTS)
  }

  /* ------------------------------------------------------------------ */
  /*  Document operations                                               */
  /* ------------------------------------------------------------------ */

  async indexProducts(docs: MeilisearchProductDocument[]): Promise<void> {
    await this.ensureConfigured()
    if (!docs.length) return
    await this.client
      .index(this.indexName)
      .addDocuments(docs)
      .waitTask(WAIT_OPTS)
  }

  async deleteProducts(ids: string[]): Promise<void> {
    await this.ensureConfigured()
    if (!ids.length) return
    await this.client
      .index(this.indexName)
      .deleteDocuments(ids)
      .waitTask(WAIT_OPTS)
  }

  /* ------------------------------------------------------------------ */
  /*  Search                                                            */
  /* ------------------------------------------------------------------ */

  async search(filters: SearchFilters): Promise<SearchResult> {
    await this.ensureConfigured()

    // Escape values for Meilisearch filter expressions to prevent injection
    const esc = (v: string) => v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')

    const filterExpressions: string[] = []

    if (filters.categoryHandles?.length) {
      filterExpressions.push(
        `category_handles IN [${filters.categoryHandles.map((v) => `"${esc(v)}"`).join(", ")}]`
      )
    }

    for (const [key, values] of Object.entries(filters.filterValues ?? {})) {
      if (!values.length) continue
      const attribute = toFilterAttribute(key)
      const conditions = values
        .map((value) => `${attribute} = "${esc(value)}"`)
        .join(" OR ")
      filterExpressions.push(`(${conditions})`)
    }

    const filter =
      filterExpressions.length > 0
        ? filterExpressions.join(" AND ")
        : undefined

    // Sort mapping — price sorts handled post-search
    let sort: string[] | undefined
    if (filters.sort === "newest" || !filters.sort) {
      sort = ["created_at:desc"]
    } else if (filters.sort === "bestselling") {
      sort = ["bestseller_rank:asc"]
    }

    const result = await this.client
      .index(this.indexName)
      .search(filters.q || "", {
        filter,
        facets: [
          "category_handles",
          ...getFacetableFilterDefinitions().map((definition) =>
            toFilterAttribute(definition.key)
          ),
        ],
        sort,
        limit: filters.limit ?? 24,
        offset: filters.offset ?? 0,
      })

    return {
      hits: result.hits as MeilisearchProductDocument[],
      totalHits:
        (result as any).totalHits ?? (result as any).estimatedTotalHits ?? 0,
      facetDistribution: result.facetDistribution ?? {},
      processingTimeMs: result.processingTimeMs,
    }
  }

  /**
   * Search with limit=0 to get only facet distribution — used for
   * disjunctive facet counts.
   */
  async searchForFacets(
    filters: SearchFilters
  ): Promise<Record<string, Record<string, number>>> {
    const result = await this.search({ ...filters, limit: 0, offset: 0 })
    return result.facetDistribution
  }

  /* ------------------------------------------------------------------ */
  /*  Search-only API key for frontend                                  */
  /* ------------------------------------------------------------------ */

  async getOrCreateSearchKey(): Promise<{
    host: string
    apiKey: string
    indexName: string
  }> {
    // Return cached result if available
    if (this.cachedSearchKey) return this.cachedSearchKey

    const KEY_NAME = "medusa-storefront-search"

    // Check if key already exists
    const { results: existingKeys } = await this.client.getKeys({
      limit: 100,
      offset: 0,
    })
    const existing = existingKeys.find((k: any) => k.name === KEY_NAME)
    if (existing) {
      this.cachedSearchKey = {
        host: this.publicHost,
        apiKey: existing.key,
        indexName: this.indexName,
      }
      return this.cachedSearchKey
    }

    // Create a search-only key scoped to the products index
    const key = await this.client.createKey({
      name: KEY_NAME,
      description: "Search-only key for storefront — auto-created by Medusa",
      actions: ["search"],
      indexes: [this.indexName],
      expiresAt: null,
    })

    this.cachedSearchKey = {
      host: this.publicHost,
      apiKey: key.key,
      indexName: this.indexName,
    }
    return this.cachedSearchKey
  }

  /* ------------------------------------------------------------------ */
  /*  Full reindex with zero-downtime swap                              */
  /* ------------------------------------------------------------------ */

  async fullReindex(docs: MeilisearchProductDocument[]): Promise<void> {
    const tempIndexName = `${this.indexName}_reindex_${Date.now()}`

    // 1. Create temp index
    await this.client
      .createIndex(tempIndexName, { primaryKey: "id" })
      .waitTask(WAIT_OPTS)

    // 2. Apply same settings to temp index
    await this.applyIndexSettings(tempIndexName)

    // 3. Add documents in batches
    const BATCH_SIZE = 500
    const tempIndex = this.client.index(tempIndexName)
    for (let i = 0; i < docs.length; i += BATCH_SIZE) {
      const batch = docs.slice(i, i + BATCH_SIZE)
      await tempIndex.addDocuments(batch).waitTask(WAIT_OPTS)
    }

    // 4. Atomic swap — live index ↔ temp index
    await this.client
      .swapIndexes([
        { indexes: [this.indexName, tempIndexName], rename: false },
      ])
      .waitTask(WAIT_OPTS)

    // 5. Delete the old index (now under the temp name)
    await this.client
      .index(tempIndexName)
      .delete()
      .waitTask(WAIT_OPTS)

    this.configured = true
  }
}
