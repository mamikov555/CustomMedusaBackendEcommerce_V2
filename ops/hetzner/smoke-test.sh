#!/usr/bin/env sh
set -e

if [ -z "${BACKEND_URL:-}" ]; then
  echo "Set BACKEND_URL first, for example: BACKEND_URL=https://api.138.199.223.178.nip.io $0"
  exit 1
fi

if [ -z "${PUBLISHABLE_API_KEY:-}" ]; then
  echo "Set PUBLISHABLE_API_KEY first."
  exit 1
fi

echo "[smoke] health"
curl -fsS "$BACKEND_URL/health"
echo

echo "[smoke] products"
curl -fsS "$BACKEND_URL/store/products?limit=1" \
  -H "x-publishable-api-key: $PUBLISHABLE_API_KEY" >/dev/null

echo "[smoke] filtered products"
curl -fsS "$BACKEND_URL/store/products/filtered?limit=1" \
  -H "x-publishable-api-key: $PUBLISHABLE_API_KEY" >/dev/null

echo "[smoke] admin"
curl -fsSI "$BACKEND_URL/app" >/dev/null

echo "[smoke] ok"
