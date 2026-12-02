// OpenNext for Cloudflare — MAGXTV.CLICK
// The Worker serves SSR (matches/notify APIs) + static assets (channels snapshot, SW, icons).
import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Default incremental cache per-isolate is enough for v1: /api/matches is
// force-dynamic and public/data/channels.json is a static asset.
export default defineCloudflareConfig({});
