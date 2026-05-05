#!/usr/bin/env bash
set -euo pipefail

schedule_seconds="${BACKUP_SCHEDULE_SECONDS:-86400}"

run_backup() {
  local stamp workdir
  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  workdir="/tmp/medusa-backup-${stamp}"

  mkdir -p "${workdir}/postgres" "${workdir}/files" "${workdir}/env"

  echo "[backup] Starting backup ${stamp}"
  PGPASSWORD="${POSTGRES_PASSWORD}" pg_dump \
    --host="${POSTGRES_HOST:-postgres}" \
    --username="${POSTGRES_USER}" \
    --dbname="${POSTGRES_DB}" \
    --format=custom \
    --file="${workdir}/postgres/medusa-${stamp}.dump"

  tar --zstd -cf "${workdir}/files/uploads-${stamp}.tar.zst" -C /backup-source uploads
  tar --zstd -cf "${workdir}/files/caddy-data-${stamp}.tar.zst" -C /backup-source caddy-data

  if [ -f /backup-source/env/.env.prod ]; then
    grep -Ev '^(JWT_SECRET|COOKIE_SECRET|STRIPE_API_KEY|STRIPE_WEBHOOK_SECRET|RESEND_API_KEY|S3_SECRET_ACCESS_KEY|POSTGRES_PASSWORD|MEILI_MASTER_KEY|RESTIC_PASSWORD)=' \
      /backup-source/env/.env.prod > "${workdir}/env/env-prod-redacted-${stamp}.txt" || true
  fi

  restic snapshots >/dev/null 2>&1 || restic init
  restic backup "${workdir}"
  restic forget ${RESTIC_FORGET_ARGS:---keep-daily 7 --keep-weekly 4 --keep-monthly 3} --prune

  rm -rf "${workdir}"
  echo "[backup] Completed backup ${stamp}"
}

while true; do
  run_backup
  sleep "${schedule_seconds}"
done
