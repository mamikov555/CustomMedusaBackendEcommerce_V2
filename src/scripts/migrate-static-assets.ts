import fs from "node:fs/promises"
import path from "node:path"
import { Client } from "pg"
import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

type AssetRef = {
  table: "image" | "product_image" | "product" | "homepage_banner"
  column: "url" | "thumbnail" | "image_url" | "mobile_image_url"
  id: string
  url: string
}

type MigratedAsset = {
  oldUrl: string
  newUrl: string
  filePath: string
}

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new Error(`${name} is required`)
  }
  return value.replace(/\/$/, "")
}

function uploadDir(): string {
  return process.env.FILE_UPLOAD_DIR || path.join(process.cwd(), "static")
}

function isSourceStaticUrl(rawUrl: string, sourceOrigin: string): boolean {
  try {
    const url = new URL(rawUrl)
    return url.origin === sourceOrigin && url.pathname.startsWith("/static/")
  } catch {
    return false
  }
}

function staticRelativePath(rawUrl: string): string {
  const url = new URL(rawUrl)
  const encodedPath = url.pathname.slice("/static/".length)
  const decoded = decodeURIComponent(encodedPath)
  const normalized = path.posix.normalize(decoded).replace(/^(\.\.\/)+/, "")
  if (!normalized || normalized === "." || normalized.startsWith("/")) {
    throw new Error(`Unsafe static asset path: ${rawUrl}`)
  }
  return normalized
}

function targetUrl(targetOrigin: string, relativePath: string): string {
  return `${targetOrigin}/static/${relativePath.split("/").map(encodeURIComponent).join("/")}`
}

async function downloadAsset(oldUrl: string, destination: string) {
  await fs.mkdir(path.dirname(destination), { recursive: true })

  try {
    await fs.access(destination)
    return
  } catch {
    // File is missing; download it below.
  }

  const response = await fetch(oldUrl)
  if (!response.ok) {
    throw new Error(`Failed to download ${oldUrl}: ${response.status} ${response.statusText}`)
  }

  const bytes = Buffer.from(await response.arrayBuffer())
  await fs.writeFile(destination, bytes)
}

async function tableExists(client: Client, table: string): Promise<boolean> {
  const result = await client.query(
    `select exists (
      select 1
      from information_schema.tables
      where table_schema = 'public'
        and table_name = $1
    ) as exists`,
    [table]
  )
  return result.rows[0]?.exists === true
}

async function firstExistingTable(client: Client, tables: string[]): Promise<string | null> {
  for (const table of tables) {
    if (await tableExists(client, table)) {
      return table
    }
  }
  return null
}

async function collectAssetRefs(client: Client, sourceOrigin: string): Promise<AssetRef[]> {
  const refs: AssetRef[] = []

  const imageTable = await firstExistingTable(client, ["image", "product_image"])
  if (imageTable) {
    const productImages = await client.query(
      `select id, url from ${imageTable} where deleted_at is null and url like $1`,
      [`${sourceOrigin}/static/%`]
    )
    refs.push(
      ...productImages.rows.map((row) => ({
        table: imageTable as "image" | "product_image",
        column: "url" as const,
        id: row.id,
        url: row.url,
      }))
    )
  }

  const productThumbnails = await client.query(
    `select id, thumbnail from product where deleted_at is null and thumbnail like $1`,
    [`${sourceOrigin}/static/%`]
  )
  refs.push(
    ...productThumbnails.rows.map((row) => ({
      table: "product" as const,
      column: "thumbnail" as const,
      id: row.id,
      url: row.thumbnail,
    }))
  )

  if (await tableExists(client, "homepage_banner")) {
    const homepageBanners = await client.query(
      `select id, image_url, mobile_image_url
       from homepage_banner
       where deleted_at is null
         and (image_url like $1 or mobile_image_url like $1)`,
      [`${sourceOrigin}/static/%`]
    )

    for (const row of homepageBanners.rows) {
      if (row.image_url && isSourceStaticUrl(row.image_url, sourceOrigin)) {
        refs.push({
          table: "homepage_banner",
          column: "image_url",
          id: row.id,
          url: row.image_url,
        })
      }
      if (row.mobile_image_url && isSourceStaticUrl(row.mobile_image_url, sourceOrigin)) {
        refs.push({
          table: "homepage_banner",
          column: "mobile_image_url",
          id: row.id,
          url: row.mobile_image_url,
        })
      }
    }
  }

  return refs
}

async function updateRefs(client: Client, refs: AssetRef[], migrated: Map<string, MigratedAsset>) {
  await client.query("begin")
  try {
    for (const ref of refs) {
      const asset = migrated.get(ref.url)
      if (!asset) continue

      if (ref.table === "image" || ref.table === "product_image") {
        await client.query(`update ${ref.table} set url = $1, updated_at = now() where id = $2`, [
          asset.newUrl,
          ref.id,
        ])
      } else if (ref.table === "product") {
        await client.query(`update product set thumbnail = $1, updated_at = now() where id = $2`, [
          asset.newUrl,
          ref.id,
        ])
      } else if (ref.column === "image_url") {
        await client.query(`update homepage_banner set image_url = $1, updated_at = now() where id = $2`, [
          asset.newUrl,
          ref.id,
        ])
      } else if (ref.column === "mobile_image_url") {
        await client.query(
          `update homepage_banner set mobile_image_url = $1, updated_at = now() where id = $2`,
          [asset.newUrl, ref.id]
        )
      }
    }
    await client.query("commit")
  } catch (error) {
    await client.query("rollback")
    throw error
  }
}

export default async function migrateStaticAssets({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const sourceOrigin = requiredEnv("STATIC_ASSET_SOURCE_ORIGIN")
  const targetOrigin = requiredEnv("MEDUSA_BACKEND_URL")
  const rootDir = uploadDir()
  const dryRun = process.env.STATIC_ASSET_MIGRATION_DRY_RUN === "true"

  const client = new Client({
    connectionString: requiredEnv("DATABASE_URL"),
  })

  await client.connect()
  try {
    const refs = await collectAssetRefs(client, sourceOrigin)
    const uniqueUrls = [...new Set(refs.map((ref) => ref.url))]
    logger.info(
      `[static-assets] Found ${refs.length} DB references across ${uniqueUrls.length} unique files from ${sourceOrigin}`
    )

    const migrated = new Map<string, MigratedAsset>()
    for (const oldUrl of uniqueUrls) {
      const relativePath = staticRelativePath(oldUrl)
      const filePath = path.join(rootDir, relativePath)
      const newUrl = targetUrl(targetOrigin, relativePath)

      logger.info(`[static-assets] ${dryRun ? "Would migrate" : "Migrating"} ${oldUrl} -> ${newUrl}`)
      if (!dryRun) {
        await downloadAsset(oldUrl, filePath)
      }

      migrated.set(oldUrl, { oldUrl, newUrl, filePath })
    }

    if (!dryRun) {
      await updateRefs(client, refs, migrated)
    }

    logger.info(
      `[static-assets] ${dryRun ? "Dry run complete" : "Migration complete"}: ${uniqueUrls.length} files, ${refs.length} references`
    )
  } finally {
    await client.end()
  }
}
