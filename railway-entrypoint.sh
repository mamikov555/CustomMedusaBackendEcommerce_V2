#!/bin/sh
set -e

if [ -z "$DATABASE_URL" ]; then
  echo "DATABASE_URL is required."
  exit 1
fi

cd /app/.medusa/server

if [ "${FILE_STORAGE_PROVIDER:-local}" = "local" ] && [ -n "$FILE_UPLOAD_DIR" ] && [ "$FILE_UPLOAD_DIR" != "static" ]; then
  echo "Configuring local upload storage at $FILE_UPLOAD_DIR..."
  mkdir -p "$FILE_UPLOAD_DIR"

  if [ -L static ]; then
    rm static
  elif [ -d static ] && [ "$(ls -A static 2>/dev/null)" ]; then
    echo "Copying existing static uploads into $FILE_UPLOAD_DIR..."
    cp -R static/. "$FILE_UPLOAD_DIR"/
    rm -rf static
  elif [ -d static ]; then
    rmdir static
  fi

  ln -s "$FILE_UPLOAD_DIR" static
fi

echo "Waiting for PostgreSQL..."
until PGCONNECT_TIMEOUT="${PGCONNECT_TIMEOUT:-5}" pg_isready -d "$DATABASE_URL" -q; do
  sleep 1
done
echo "PostgreSQL is ready."

echo "Running database migrations..."
npx medusa db:migrate

if [ "$RUN_DEMO_SEED" = "true" ]; then
  echo "Seeding demo database..."
  npx medusa exec ./src/scripts/seed.ts || echo "Seeding failed or already seeded, continuing..."
fi

if [ -n "$MEILISEARCH_HOST" ]; then
  echo "Reindexing Meilisearch..."
  npx medusa exec ./src/scripts/reindex-meilisearch.ts || echo "Meilisearch reindex skipped."
fi

echo "Starting Medusa..."
exec "$@"
