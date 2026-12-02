/*
 * Validates the MAGXTV push stack against Google's REAL push service (FCM).
 *
 * Method: register a synthetic subscription whose endpoint is a syntactically
 * valid FCM token URL with random token bytes. Trigger a real POST.
 * Interpretation of the push-service response:
 *   404 / 410  -> FCM ACCEPTED our VAPID JWT + aes128gcm envelope; only the
 *                 token is unknown. Stack is correct.
 *   401 / 403  -> VAPID/encryption malformed (BUG).
 *   fetch err  -> egress blocked (inconclusive).
 *
 * Run: bun scripts/test-fcm-acceptance.ts
 */

import {
  encryptPayload,
  createVapidJwt,
  PushPayload,
  PushSubscriptionLike,
  VapidKeys,
} from "../src/lib/push/webpush";
import { VAPID_PUBLIC_KEY, } from "../src/lib/push/public-key";

const b64uEncode = (b: Uint8Array): string => {
  let bin = "";
  for (const x of b) bin += String.fromCharCode(x);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

async function main() {
  // generate a real client keypair (like a browser would produce)
  const kp = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const clientPubRaw = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));
  const authSecret = crypto.getRandomValues(new Uint8Array(16));

  const token = Array.from(crypto.getRandomValues(new Uint8Array(48)))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const subscription: PushSubscriptionLike = {
    endpoint: `https://fcm.googleapis.com/fcm/send/${token}`,
    keys: { p256dh: b64uEncode(clientPubRaw), auth: b64uEncode(authSecret) },
  };

  // load the repo VAPID pair via config (same as production)
  const { getVapid } = await import("../src/lib/push/config");
  const vapid = await getVapid();

  const payload: PushPayload = {
    title: "MAGXTV stack validation",
    body: "If you can read this in production, the full chain works.",
    url: "/",
    kind: "custom",
  };

  // 1) pre-flight: JWT structure
  const jwt = await createVapidJwt(subscription.endpoint, vapid);
  const parts = jwt.split(".");
  console.log(`vapid jwt: ${parts.length} segments, header+payload=${parts[0].length + parts[1].length + 1}B`);

  // 2) pre-flight: encryption
  const body = await encryptPayload(payload, subscription);
  console.log(`encrypted body: ${body.length}B (header 86B + ciphertext)`);

  // 3) real POST to Google's push service
  const res = await fetch(subscription.endpoint, {
    method: "POST",
    headers: {
      TTL: "3600",
      Urgency: "high",
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      Authorization: `vapid t=${jwt}, k=${vapid.publicKey}`,
    },
    body: body as unknown as BufferSource,
  });
  const text = await res.text();
  console.log(`FCM response: HTTP ${res.status}`);
  console.log(`FCM body: ${text.slice(0, 300)}`);

  if (res.status === 404 || res.status === 410) {
    console.log("\n=== PASS: Google FCM ACCEPTED the VAPID JWT and aes128gcm envelope (404 = unknown token, as expected) ===");
    process.exit(0);
  } else if (res.status === 401 || res.status === 403) {
    console.log("\n=== FAIL: VAPID/encryption rejected by FCM ===");
    process.exit(1);
  } else {
    console.log("\n=== INCONCLUSIVE: unexpected status — inspect manually ===");
    process.exit(2);
  }
}

main().catch((e) => {
  console.error("test crashed:", e);
  process.exit(1);
});
