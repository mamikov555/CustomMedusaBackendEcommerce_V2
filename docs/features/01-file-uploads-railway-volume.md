# Feature 01: File Upload Persistence on Railway

The template uses Medusa's local file provider by default. On Railway, container files are not the right place for production uploads. Use a Railway Volume for low-cost durable storage.

Uploaded product images and homepage banner images should be written to the mounted volume.

---

## Current Setup

| File | Responsibility |
|------|----------------|
| `medusa-config.ts` | Registers local or S3-compatible Medusa file provider |
| `.env.template` | Documents `FILE_STORAGE_PROVIDER`, `FILE_UPLOAD_DIR`, and optional S3 vars |
| `.gitignore` | Ignores local `static/` upload files |

Local provider defaults:

```bash
FILE_STORAGE_PROVIDER=local
FILE_UPLOAD_DIR=static
```

Medusa serves uploaded local files under:

```text
{MEDUSA_BACKEND_URL}/static/...
```

---

## Railway Volume

Railway setup:

1. Open the project canvas.
2. Create a `Volume`.
3. Attach it to the Medusa backend service.
4. Mount it at:

```text
/data
```

Backend env:

```bash
FILE_STORAGE_PROVIDER=local
FILE_UPLOAD_DIR=/data/static
```

This persists uploaded files across redeploys/restarts while avoiding another paid provider.

At startup, `railway-entrypoint.sh` creates a symlink from `.medusa/server/static` to `FILE_UPLOAD_DIR`. This keeps Medusa's hardcoded `/static` serving path aligned with the Railway Volume path.

Tradeoffs:

- Keep one backend replica.
- The volume is tied to the Railway service/region.
- Images uploaded before the volume existed may need re-uploading.
- For stronger portability or disaster recovery, use S3/R2 later.

---

## Optional S3/R2

```bash
FILE_STORAGE_PROVIDER=s3
S3_FILE_URL=https://cdn.example.com/uploads
S3_BUCKET=your-bucket
S3_REGION=auto
S3_ENDPOINT=https://...
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
S3_PREFIX=uploads/
```

Use this only when the project needs stronger portability, CDN behavior, multi-replica support, or disaster recovery.

---

## Verification

1. Attach a Railway Volume or configure S3/R2.
2. Deploy.
3. Log into Medusa Admin.
4. Create or edit a product, or create a homepage banner.
5. Upload an image.
6. Confirm the image appears in Admin.
7. Open the image URL under `{MEDUSA_BACKEND_URL}/static/...`.
8. Redeploy the backend service.
9. Confirm the image still loads.
