# MAGXTV.CLICK

Live-sports webapp for **magxtv.click**: real-time match coverage, an open-catalog TV
channel player, and automatic device notifications for upcoming and live matches.

Built with Next.js 16 + React 19 + Tailwind v4, deployed to Cloudflare Workers via
OpenNext. Web Push is fully self-hosted (RFC 8291 / 8188 / 8292 over pure WebCrypto —
no third-party push SDK).

## Features

- **Live & schedule** — deterministic daily fixture provider (8 sports, live minute-by-minute
  scores, day-grouped schedule with sport filters). A provider adapter interface makes it
  drop-in to attach a real fixtures API later (`src/lib/matches/provider.ts`).
- **TV Channels** — 1,400+ curated channels from the [iptv-org](https://github.com/iptv-org/iptv)
  open catalog (sports / news / entertainment / movies / kids / music / documentary) with
  search, category filters, a "Popular" strip and an HLS player (`hls.js` + native fallback).
  Snapshot lives at `public/data/channels.json`; regenerate with `bun scripts/build-channel-data.ts`.
- **Auto notifications** — Web Push with VAPID; a heads-up alert 30 minutes before kickoff and
  an instant alert when a match goes live, de-duplicated per (matchId, kind) in KV.

## Architecture

```
┌────────────────────────┐        ┌───────────────────────────┐
│  magxtv-click (Worker) │        │  magxtv-notifier (Worker) │
│  Next.js via OpenNext  │        │  cron * * * * *           │
│  - /        (SSR app)  │        │  - rebuild schedule       │
│  - /api/matches        │        │  - compute due events     │
│  - /api/push/*         │◄──────►│  - dedup via KV           │
│  - static assets       │  same  │  - fan out Web Push       │
└───────────┬────────────┘  KVNS  └────────────┬──────────────┘
            │                                  │
            └──────────► MAGXTV_KV ◄───────────┘
                 subscriptions (sub:*) + sent markers (sent:*)
```

Both workers compute the **same deterministic schedule**, so the notifier knows exactly
when a match crosses a notification threshold. `markSentOnce` in the shared KV namespace
guarantees at-most-once delivery per match and kind.

## Local development

```bash
bun install
bun run dev            # http://localhost:3001
bun run test:push      # RFC 8291/8188/8292 round-trip against a local decryptor
bun run build:channels # refresh public/data/channels.json from iptv-org
bun run gen:vapid      # generate a VAPID keypair -> private/vapid.json (git-ignored)
```

Dev push storage is a JSON file (`db/push-store.json`); production uses the `MAGXTV_KV`
binding — chosen automatically at runtime.

The VAPID private key is **not** in the repository. Put it in `private/vapid.json`
(git-ignored) or set `VAPID_PRIVATE_JWK_JSON`. See `.env.example`.

## Deploy (Cloudflare)

One-time:

```bash
export CLOUDFLARE_API_TOKEN=...   # Workers + KV + DNS for the magxtv.click zone
bunx wrangler kv namespace create MAGXTV_KV
#   -> put the id in wrangler.jsonc and notifier/wrangler.jsonc
bunx wrangler secret put VAPID_PRIVATE_JWK_JSON
(cd notifier && bunx wrangler secret put VAPID_PRIVATE_JWK_JSON)
```

Then, every deploy:

```bash
bash scripts/deploy-cf.sh   # builds + deploys site worker and notifier worker
```

Admin: `POST /api/push/test?sample=live|upcoming` sends real template notifications
(guarded by `ADMIN_TOKEN` when set).

## Push protocol stack

`src/lib/push/webpush.ts` implements the full sender side from scratch, so the exact same
code runs in Bun (dev), Node and Workers (production):

- RFC 8292 VAPID — ES256 JWT (`Authorization: vapid t=…, k=…`)
- RFC 8291 — ECDH P-256 + HKDF key derivation
- RFC 8188 — `aes128gcm` content encoding (single record, 4096 rs)

Verified by `scripts/test-push-roundtrip.ts` (independent client-side decryptor) and
`scripts/test-fcm-acceptance.ts` (real POST to `fcm.googleapis.com`).
