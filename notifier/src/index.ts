// MAGXTV notifier — standalone Cloudflare Worker with a 1-minute cron trigger.
// Every tick it:
//   1. rebuilds the deterministic match schedule for `now` (same code the site
//      runs, so both sides always agree on statuses)
//   2. computes which notifications are due (T-30min heads-up + just-went-live)
//   3. de-duplicates per (matchId, kind) via the MAGXTV_KV store
//   4. fans out encrypted Web Push messages to every subscriber (VAPID ES256)
//   5. prunes subscriptions the push service reports as gone (404/410)
//
// Required bindings / secrets:
//   KV binding : MAGXTV_KV                  (same namespace the site uses)
//   secret     : VAPID_PRIVATE_JWK_JSON     (wrangler secret put ...)
//   vars       : VAPID_PUBLIC_KEY, VAPID_SUBJECT (see notifier/wrangler.jsonc)

import { getProvider } from "../../src/lib/matches/provider";
import { computeNotifyEvents, dedupKey, notificationCopy } from "../../src/lib/notify/rules";
import { getVapid } from "../../src/lib/push/config";
import { sendNotification, PushPayload } from "../../src/lib/push/webpush";
import { KvPushStore, StoredSub } from "../../src/lib/store/push-store";

export interface Env {
  MAGXTV_KV: ConstructorParameters<typeof KvPushStore>[0];
  VAPID_PRIVATE_JWK_JSON: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_SUBJECT?: string;
}

async function runOnce(env: Env): Promise<{
  matches: number;
  events: number;
  fired: number;
  subs: number;
  sent: number;
  failed: number;
  removedGone: number;
}> {
  const now = Date.now();
  const matches = getProvider().getMatches(now);
  const events = computeNotifyEvents(matches, now);

  const stats = { matches: matches.length, events: events.length, fired: 0, subs: 0, sent: 0, failed: 0, removedGone: 0 };
  if (events.length === 0) return stats;

  const store = new KvPushStore(env.MAGXTV_KV);
  const vapid = await getVapid({
    privateKeyJwk: env.VAPID_PRIVATE_JWK_JSON,
    publicKey: env.VAPID_PUBLIC_KEY,
    subject: env.VAPID_SUBJECT,
  });

  for (const event of events) {
    // mark first, send after — guarantees at-most-once even under cron overlap
    const first = await store.markSentOnce(dedupKey(event.match, event.kind));
    if (!first) continue;
    stats.fired++;

    const copy = notificationCopy(event.match, event.kind);
    const payload: PushPayload = {
      title: copy.title,
      body: copy.body,
      tag: copy.tag,
      url: copy.url,
      matchId: event.match.id,
      kind: event.kind,
    };

    const subs: StoredSub[] = await store.list();
    stats.subs = subs.length;

    const results = await Promise.all(
      subs.map(async (sub) => ({ sub, res: await sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, payload, vapid) })),
    );
    for (const { sub, res } of results) {
      if (res.ok) stats.sent++;
      else {
        stats.failed++;
        if (res.gone) {
          await store.remove(sub.endpoint);
          stats.removedGone++;
        } else if (res.error) {
          console.error(`push ${sub.id} failed: ${res.error}`);
        }
      }
    }
  }
  return stats;
}

const worker = {
  async scheduled(_event: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<void> {
    ctx.waitUntil(
      runOnce(env)
        .then((s) => {
          if (s.fired > 0) console.log(JSON.stringify(s));
        })
        .catch((e) => console.error("notifier run failed:", e)),
    );
  },

  // tiny health endpoint for manual checks
  async fetch(): Promise<Response> {
    return Response.json({ ok: true, service: "magxtv-notifier", cron: "* * * * *" });
  },
};

export default worker;

