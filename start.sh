#!/bin/sh

if [ -z "$DATABASE_URL" ]; then
  echo "DATABASE_URL is required. Set it to your Neon pooled connection string."
  exit 1
fi

# Wait for the configured PostgreSQL database before running migrations.
echo "Waiting for PostgreSQL from DATABASE_URL..."
until PGCONNECT_TIMEOUT="${PGCONNECT_TIMEOUT:-5}" pg_isready -d "$DATABASE_URL" -q; do
  sleep 1
done
echo "PostgreSQL is ready."

# Run migrations and start server
echo "Running database migrations..."
yarn medusa db:migrate

if [ "$RUN_DEMO_SEED" = "true" ]; then
  echo "Seeding demo database..."
  yarn seed || echo "Seeding failed or already seeded, continuing..."
else
  echo "Skipping demo seed. Set RUN_DEMO_SEED=true to seed sample data."
fi

# Reindex Meilisearch (non-blocking — server starts even if this fails)
if [ -n "$MEILISEARCH_HOST" ]; then
  echo "Reindexing Meilisearch..."
  npx medusa exec ./src/scripts/reindex-meilisearch.ts || echo "Meilisearch reindex skipped (not ready or not configured)"
fi

echo "Starting Medusa development server..."
yarn dev
