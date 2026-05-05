#!/bin/sh
set -e

if [ -z "$DATABASE_URL" ]; then
  echo "DATABASE_URL is required."
  exit 1
fi

cd /app/.medusa/server

if [ "${FILE_STORAGE_PROVIDER:-local}" = "local" ] && [ -n "$FILE_UPLOAD_DIR" ] && [ "$FILE_UPLOAD_DIR" != "static" ]; then
  mkdir -p "$FILE_UPLOAD_DIR"
  if [ -L static ]; then
    rm static
  elif [ -d static ] && [ "$(ls -A static 2>/dev/null)" ]; then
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

if [ "${RUN_MIGRATIONS:-false}" = "true" ]; then
  echo "Running database migrations..."
  npx medusa db:migrate
else
  echo "Skipping database migrations."
fi

if [ "${RUN_DEMO_SEED:-false}" = "true" ]; then
  echo "Seeding demo database..."
  npx medusa exec ./src/scripts/seed.js || npx medusa exec ./src/scripts/seed.ts || echo "Seeding failed or already seeded, continuing..."
fi

if [ "${RUN_MEILISEARCH_REINDEX_ON_START:-false}" = "true" ] && [ -n "$MEILISEARCH_HOST" ]; then
  echo "Reindexing Meilisearch..."
  npx medusa exec ./src/scripts/reindex-meilisearch.js || npx medusa exec ./src/scripts/reindex-meilisearch.ts || echo "Meilisearch reindex skipped."
fi

echo "Starting Medusa..."
exec "$@"
