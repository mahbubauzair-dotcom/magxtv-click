// MAGXTV — push broadcast helper (used by the site test endpoint and by the
// notifier cron worker, which imports this module relatively).

import { sendNotification, PushPayload } from "../push/webpush";
import { getVapid } from "../push/config";
import { getPushStore } from "../store/push-store";

export interface BroadcastResult {
  total: number;
  sent: number;
  failed: number;
  removedGone: number;
  errors: string[];
}

export async function broadcast(
  payload: PushPayload,
  vapid?: { publicKey?: string; privateKeyJwk?: string; subject?: string },
): Promise<BroadcastResult> {
  const store = await getPushStore();
  const subs = await store.list();
  const v = await getVapid(vapid);
  const result: BroadcastResult = { total: subs.length, sent: 0, failed: 0, removedGone: 0, errors: [] };

  await Promise.all(
    subs.map(async (sub) => {
      const res = await sendNotification(
        { endpoint: sub.endpoint, keys: sub.keys },
        payload,
        v,
      );
      if (res.ok) {
        result.sent++;
      } else {
        result.failed++;
        if (res.error) result.errors.push(`${sub.id}: ${res.error}`);
        if (res.gone) {
          await store.remove(sub.endpoint);
          result.removedGone++;
        }
      }
    }),
  );
  return result;
}
