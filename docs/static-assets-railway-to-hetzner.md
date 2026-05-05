# Static Assets Railway To Hetzner Migration

Database migration restores image URLs exactly as they were stored. If product images or homepage banners were uploaded to Railway local storage, the restored DB will still point to URLs like:

```text
https://medusa-backend-production-8449.up.railway.app/static/...
```

Run this asset migration after restoring the Neon database and before connecting the frontend fully to Hetzner.

## What It Migrates

The script:

- scans `product_image.url`
- scans `image.url` on Medusa versions where product image rows are stored in the physical `image` table
- scans `product.thumbnail`
- scans `homepage_banner.image_url`
- scans `homepage_banner.mobile_image_url`
- downloads matching old `/static/...` files from Railway
- writes them into Hetzner `FILE_UPLOAD_DIR` (`/data/static` in production)
- updates DB URLs to `MEDUSA_BACKEND_URL/static/...`

External URLs that do not match `STATIC_ASSET_SOURCE_ORIGIN/static/...` are left unchanged.

## Run On Hetzner

Pull the latest code and rebuild Medusa so the compiled script exists in the production image:

```bash
cd /opt/<client>/backend
git pull
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --build medusa-server medusa-worker
```

Dry run first:

```bash
docker compose --env-file .env.prod -f docker-compose.prod.yml exec \
  -e STATIC_ASSET_SOURCE_ORIGIN=https://medusa-backend-production-8449.up.railway.app \
  -e STATIC_ASSET_MIGRATION_DRY_RUN=true \
  medusa-server \
  npx medusa exec ./src/scripts/migrate-static-assets.js
```

Run the real migration:

```bash
docker compose --env-file .env.prod -f docker-compose.prod.yml exec \
  -e STATIC_ASSET_SOURCE_ORIGIN=https://medusa-backend-production-8449.up.railway.app \
  medusa-server \
  npx medusa exec ./src/scripts/migrate-static-assets.js
```

Then reindex Meilisearch because indexed product image URLs may still contain the old origin:

```bash
docker compose --env-file .env.prod -f docker-compose.prod.yml exec medusa-server \
  npx medusa exec ./src/scripts/reindex-meilisearch.js
```

## Verify

Check API output:

```bash
curl "https://api.<server-ip>.nip.io/store/products/filtered?limit=1&region_id=<region-id>" \
  -H "x-publishable-api-key: <publishable-key>"
```

The product image URLs should start with:

```text
https://api.<server-ip>.nip.io/static/
```

Check one static file directly:

```bash
curl -I "https://api.<server-ip>.nip.io/static/<file-name>"
```

Finally redeploy or refresh the Netlify frontend and verify:

- homepage banners load
- product cards load
- PDP gallery loads
- search/filter results load images

## Notes

- Run this before deleting or disabling the old Railway backend, because the script downloads files from Railway.
- If an old Railway URL returns `404`, the script stops so you can decide whether to recover that file or remove the DB reference.
- If the script is interrupted, it is safe to rerun. Existing files are skipped and already-updated URLs no longer match the source origin.
