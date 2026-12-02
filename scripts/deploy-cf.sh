#!/usr/bin/env bash
# MAGXTV.CLICK — build and deploy both Cloudflare pieces.
#
#   site      : Next.js app on a Worker (OpenNext), serves / + /api/* + static assets
#   notifier  : 1-minute cron worker that fans out Web Push notifications
#
# Prerequisites (one-time):
#   1. CLOUDFLARE_API_TOKEN env (Workers Scripts:Edit, KV Storage:Edit, Zone DNS:Edit for magxtv.click)
#      export CLOUDFLARE_API_TOKEN=...
#   2. wrangler kv namespace create MAGXTV_KV        -> paste id into wrangler.jsonc + notifier/wrangler.jsonc
#   3. wrangler secret put VAPID_PRIVATE_JWK_JSON    (run in repo root AND in notifier/)
#   4. optionally: wrangler secret put ADMIN_TOKEN   (guards /api/push/test)
set -euo pipefail
cd "$(dirname "$0")/.."

echo "==> building Next.js (OpenNext)"
bun run build:cf

echo "==> deploying site worker"
bunx wrangler deploy

echo "==> deploying notifier cron worker"
(cd notifier && bunx wrangler deploy)

echo "==> done. Check:"
echo "    https://www.magxtv.click/"
echo "    curl -s https://www.magxtv.click/api/matches | head -c 300"
