# Image Optimization

The backend keeps original uploaded files as the source of truth under `/static`, then generates cached display derivatives for the storefront.

This avoids serving huge Admin uploads directly to product cards and PDP galleries. For example, a `1100x1376` PNG should not be used as a `320px` product-card thumbnail.

## Backend Route

Use:

```bash
GET /images/optimized?url=<static-url>&w=320&format=webp&q=78
```

Supported output formats:

- `webp` by default
- `avif`
- `jpeg`
- `png`

Supported widths are normalized to the closest safe size:

```txt
96, 160, 240, 320, 480, 640, 800, 960, 1200, 1600
```

The route only accepts local Medusa static files from the current `MEDUSA_BACKEND_URL` origin:

```txt
{MEDUSA_BACKEND_URL}/static/...
```

Remote URLs and already optimized files are rejected. This keeps the route from becoming an open image proxy.

Generated files are stored in:

```txt
{FILE_UPLOAD_DIR}/_optimized
```

Responses include long-lived immutable cache headers. The first request for a size generates the file; later requests are served from disk.

## Frontend Usage

The Astro storefront should use `srcset` for every product and banner image:

- Product card images: `240w, 320w, 480w, 640w`
- PDP thumbnails: `96w, 160w, 240w`
- PDP main image: `480w, 640w, 800w, 960w, 1200w`
- Homepage banners: `800w, 1200w, 1600w`

The current FE helper is:

```ts
imageVariant(url, width)
imageSrcSet(url, widths)
```

It optimizes only same-backend `/static/...` URLs and falls back to the original URL for external images.

## Deployment

After pulling changes on the VPS:

```bash
cd /opt/jotis/backend
git pull
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --build medusa-server medusa-worker
```

Deploy the frontend after updating the storefront image helper/templates.

## Smoke Test

Use any migrated static image URL:

```bash
curl -I "https://api.<server-ip>.nip.io/images/optimized?url=https%3A%2F%2Fapi.<server-ip>.nip.io%2Fstatic%2Fexample.png&w=320&format=webp&q=78"
```

Expected:

- `200`
- `Content-Type: image/webp`
- `Cache-Control: public, max-age=31536000, immutable`

Then check:

```bash
docker compose --env-file .env.prod -f docker-compose.prod.yml exec medusa-server \
  ls -lah /data/static/_optimized
```

## Notes

- Keep originals. Do not overwrite Admin uploads with WebP-only files.
- This setup is enough for a single fast Hetzner VPS.
- Once a real domain exists, Cloudflare in front of Caddy can add another cache layer, but the backend derivative cache still remains useful and reproducible.
