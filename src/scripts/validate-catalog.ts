import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, QueryContext } from "@medusajs/framework/utils"
import {
  extractFilterValues,
  getFacetableFilterDefinitions,
} from "../lib/storefront-filters"

type CatalogIssue = {
  severity: "error" | "warning"
  product_id?: string
  variant_id?: string
  code: string
  message: string
}

function requiredFilters() {
  const configured = process.env.CATALOG_REQUIRED_FILTERS
  if (configured) {
    return configured
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean)
  }

  return ["category", "variant_title"]
}

function addIssue(issues: CatalogIssue[], issue: CatalogIssue) {
  issues.push(issue)
}

function hasValidHandle(handle: unknown) {
  return typeof handle === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(handle)
}

export default async function validateCatalog({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const issues: CatalogIssue[] = []

  const {
    data: [region],
  } = await query.graph({
    entity: "region",
    fields: ["id", "currency_code"],
    pagination: { skip: 0, take: 1 },
  })

  if (!region?.currency_code) {
    addIssue(issues, {
      severity: "warning",
      code: "NO_REGION",
      message: "No region found. Price checks will be incomplete.",
    })
  }

  const { data: products } = await query.graph({
    entity: "product",
    fields: [
      "id",
      "title",
      "handle",
      "status",
      "thumbnail",
      "material",
      "discountable",
      "images.url",
      "categories.name",
      "categories.handle",
      "collection.title",
      "collection.handle",
      "tags.value",
      "type.value",
      "type.name",
      "options.id",
      "options.title",
      "variants.id",
      "variants.title",
      "variants.sku",
      "+variants.manage_inventory",
      "variants.inventory_items.inventory_item_id",
      "variants.options.value",
      "variants.options.option_id",
      ...(region?.currency_code
        ? [
            "variants.calculated_price.calculated_amount",
            "variants.calculated_price.currency_code",
          ]
        : []),
    ],
    filters: { status: "published" },
    pagination: { skip: 0, take: 1000 },
    ...(region?.currency_code && {
      context: {
        variants: {
          calculated_price: QueryContext({
            region_id: region.id,
            currency_code: region.currency_code,
          }),
        },
      },
    }),
  })

  const duplicateHandles = new Map<string, string[]>()
  for (const product of (products ?? []) as any[]) {
    if (product.handle) {
      const handles = duplicateHandles.get(product.handle) ?? []
      handles.push(product.id)
      duplicateHandles.set(product.handle, handles)
    }
  }

  for (const [handle, productIds] of duplicateHandles) {
    if (productIds.length > 1) {
      addIssue(issues, {
        severity: "error",
        code: "DUPLICATE_HANDLE",
        message: `Handle "${handle}" is used by ${productIds.length} published products.`,
      })
    }
  }

  const filterDefinitions = getFacetableFilterDefinitions()
  const configuredRequiredFilters = new Set(requiredFilters())

  for (const product of (products ?? []) as any[]) {
    if (!product.title) {
      addIssue(issues, {
        severity: "error",
        product_id: product.id,
        code: "MISSING_TITLE",
        message: "Published product is missing a title.",
      })
    }

    if (!hasValidHandle(product.handle)) {
      addIssue(issues, {
        severity: "error",
        product_id: product.id,
        code: "INVALID_HANDLE",
        message: `Product handle "${product.handle ?? ""}" is missing or not SEO-safe.`,
      })
    }

    if (!product.thumbnail && !(product.images ?? []).length) {
      addIssue(issues, {
        severity: "error",
        product_id: product.id,
        code: "MISSING_IMAGE",
        message: "Published product has no thumbnail or images.",
      })
    }

    if (!(product.categories ?? []).length) {
      addIssue(issues, {
        severity: "error",
        product_id: product.id,
        code: "MISSING_CATEGORY",
        message: "Published product has no category.",
      })
    }

    if (!(product.variants ?? []).length) {
      addIssue(issues, {
        severity: "error",
        product_id: product.id,
        code: "MISSING_VARIANTS",
        message: "Published product has no variants.",
      })
    }

    for (const variant of (product.variants ?? []) as any[]) {
      if (!variant.title) {
        addIssue(issues, {
          severity: "error",
          product_id: product.id,
          variant_id: variant.id,
          code: "MISSING_VARIANT_TITLE",
          message: "Variant is missing a title.",
        })
      }

      if (
        region?.currency_code &&
        variant.calculated_price?.calculated_amount == null
      ) {
        addIssue(issues, {
          severity: "error",
          product_id: product.id,
          variant_id: variant.id,
          code: "MISSING_PRICE",
          message: `Variant has no calculated price for ${region.currency_code}.`,
        })
      }

      if (
        variant.manage_inventory === true &&
        !(variant.inventory_items ?? []).length
      ) {
        addIssue(issues, {
          severity: "warning",
          product_id: product.id,
          variant_id: variant.id,
          code: "MISSING_INVENTORY_LINK",
          message: "Variant manages inventory but has no inventory item link.",
        })
      }
    }

    for (const definition of filterDefinitions) {
      if (!configuredRequiredFilters.has(definition.key)) {
        continue
      }

      const values = extractFilterValues(product, definition)
      if (!values.length) {
        addIssue(issues, {
          severity: "warning",
          product_id: product.id,
          code: "MISSING_FILTER_VALUE",
          message: `Product has no value for required filter "${definition.key}".`,
        })
      }
    }
  }

  const errorCount = issues.filter((issue) => issue.severity === "error").length
  const warningCount = issues.filter(
    (issue) => issue.severity === "warning"
  ).length

  logger.info(
    `Catalog validation checked ${(products ?? []).length} published product(s): ${errorCount} error(s), ${warningCount} warning(s).`
  )

  if (issues.length) {
    console.log(JSON.stringify({ issues }, null, 2))
  }

  if (errorCount > 0) {
    process.exitCode = 1
  }
}

