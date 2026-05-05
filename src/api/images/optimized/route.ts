import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import sharp from "sharp"

const ALLOWED_WIDTHS = [96, 160, 240, 320, 480, 640, 800, 960, 1200, 1600]
const ALLOWED_FORMATS = ["webp", "avif", "jpeg", "png"] as const
type ImageFormat = (typeof ALLOWED_FORMATS)[number]

function uploadDir(): string {
  return process.env.FILE_UPLOAD_DIR || path.join(process.cwd(), "static")
}

function backendOrigin(): string {
  return new URL(process.env.MEDUSA_BACKEND_URL || "http://localhost:9000").origin
}

function closestWidth(raw: unknown): number {
  const requested = Math.max(1, Number(raw) || 640)
  return ALLOWED_WIDTHS.reduce((best, width) =>
    Math.abs(width - requested) < Math.abs(best - requested) ? width : best
  )
}

function quality(raw: unknown): number {
  const requested = Number(raw) || 78
  return Math.max(40, Math.min(92, Math.round(requested)))
}

function format(raw: unknown): ImageFormat {
  return ALLOWED_FORMATS.includes(raw as ImageFormat)
    ? (raw as ImageFormat)
    : "webp"
}

function sourcePath(rawUrl: unknown): string | null {
  try {
    if (typeof rawUrl !== "string" || !rawUrl.trim()) {
      return null
    }

    const baseOrigin = backendOrigin()
    const url = rawUrl.startsWith("/static/")
      ? new URL(rawUrl, baseOrigin)
      : new URL(rawUrl)

    if (url.origin !== baseOrigin || !url.pathname.startsWith("/static/")) {
      return null
    }

    const relativePath = decodeURIComponent(url.pathname.slice("/static/".length))
    const root = path.resolve(uploadDir())
    const absolutePath = path.resolve(root, relativePath)

    if (!absolutePath.startsWith(`${root}${path.sep}`) || relativePath.startsWith("_optimized/")) {
      return null
    }

    return absolutePath
  } catch {
    return null
  }
}

function cachePath(source: string, width: number, format: ImageFormat, q: number): string {
  const key = crypto
    .createHash("sha256")
    .update(`${source}:${width}:${format}:${q}`)
    .digest("hex")
    .slice(0, 24)

  return path.join(uploadDir(), "_optimized", `${key}-${width}w-q${q}.${format}`)
}

function contentType(format: ImageFormat): string {
  if (format === "jpeg") return "image/jpeg"
  return `image/${format}`
}

async function sendFile(res: MedusaResponse, filePath: string, format: ImageFormat) {
  res.setHeader("Content-Type", contentType(format))
  res.setHeader("Cache-Control", "public, max-age=31536000, immutable")
  res.setHeader("Vary", "Accept")
  fs.createReadStream(filePath).pipe(res)
}

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const source = sourcePath(req.query.url)
  if (!source || !fs.existsSync(source)) {
    return res.status(404).json({
      type: "not_found",
      message: "Image source was not found.",
    })
  }

  const width = closestWidth(req.query.w)
  const outputFormat = format(req.query.format)
  const q = quality(req.query.q)
  const outputPath = cachePath(source, width, outputFormat, q)

  if (fs.existsSync(outputPath)) {
    return sendFile(res, outputPath, outputFormat)
  }

  await fs.promises.mkdir(path.dirname(outputPath), { recursive: true })

  let pipeline = sharp(source, { limitInputPixels: 40_000_000 })
    .rotate()
    .resize({
      width,
      withoutEnlargement: true,
      fit: "inside",
    })

  if (outputFormat === "webp") {
    pipeline = pipeline.webp({ quality: q, effort: 5 })
  } else if (outputFormat === "avif") {
    pipeline = pipeline.avif({ quality: q, effort: 5 })
  } else if (outputFormat === "jpeg") {
    pipeline = pipeline.jpeg({ quality: q, mozjpeg: true })
  } else {
    pipeline = pipeline.png({ quality: q, compressionLevel: 9 })
  }

  await pipeline.toFile(outputPath)
  return sendFile(res, outputPath, outputFormat)
}
