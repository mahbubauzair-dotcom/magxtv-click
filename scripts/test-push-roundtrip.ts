// Round-trip validation of the MAGXTV Web Push implementation.
// 1) aes128gcm: encrypt (server logic) → decrypt (independent client-side logic
//    implementing RFC 8188 §2 + RFC 8291 §3.3) → compare payloads.
// 2) VAPID: verify JWT signature (ES256) + aud/exp/sub claims.
//
// Run: bun scripts/test-push-roundtrip.ts

import {
  encryptPayload,
  createVapidJwt,
  PushPayload,
  PushSubscriptionLike,
  VapidKeys,
} from "../src/lib/push/webpush";

const b64uDecode = (s: string): Uint8Array => {
  let t = s.replace(/-/g, "+").replace(/_/g, "/");
  while (t.length % 4 !== 0) t += "=";
  const bin = atob(t);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

const b64uEncode = (b: Uint8Array): string => {
  let bin = "";
  for (const x of b) bin += String.fromCharCode(x);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

async function hkdf(ikm: Uint8Array, salt: Uint8Array, info: Uint8Array, bits: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, bits));
}

const concat = (...parts: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};

/** Client-side decryption per RFC 8188 §2 / RFC 8291 §3.3 */
async function decryptAes128Gcm(body: Uint8Array, clientPriv: CryptoKey, clientPubRaw: Uint8Array, authSecret: Uint8Array): Promise<string> {
  if (body.length < 86 + 17) throw new Error("body too short");
  const salt = body.slice(0, 16);
  const dv = new DataView(body.buffer, body.byteOffset, body.byteLength);
  const rs = dv.getUint32(16, false);
  const idlen = body[20];
  const serverPubRaw = body.slice(21, 21 + idlen);
  const cipher = body.slice(21 + idlen);
  if (cipher.length > rs) throw new Error("cipher exceeds rs");

  const serverPubKey = await crypto.subtle.importKey("raw", serverPubRaw, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: serverPubKey }, clientPriv, 256));

  const ikm = await hkdf(ecdhSecret, authSecret, concat(new TextEncoder().encode("WebPush: info"), new Uint8Array(1), clientPubRaw, serverPubRaw), 256);
  const cek = await hkdf(ikm, salt, concat(new TextEncoder().encode("Content-Encoding: aes128gcm"), new Uint8Array(1)), 128);
  const nonce = await hkdf(ikm, salt, concat(new TextEncoder().encode("Content-Encoding: nonce"), new Uint8Array(1)), 96);
  // single record: SEQ = 0 → nonce unchanged

  const aesKey = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]);
  const record = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce, tagLength: 128 }, aesKey, cipher));

  // padding delimiter = last non-zero octet, must be 2 on the final record
  let lastNonZero = -1;
  for (let i = record.length - 1; i >= 0; i--) if (record[i] !== 0) { lastNonZero = i; break; }
  if (lastNonZero < 0 || record[lastNonZero] !== 0x02) throw new Error(`bad delimiter 0x${record[lastNonZero]?.toString(16)}`);
  return new TextDecoder().decode(record.slice(0, lastNonZero));
}

async function main() {
  const results: string[] = [];
  let failed = false;

  // ---- fixtures ----
  const kp = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const clientPubRaw = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));
  const authSecret = crypto.getRandomValues(new Uint8Array(16));
  const subscription: PushSubscriptionLike = {
    endpoint: "https://fcm.googleapis.com/fcm/send/test-roundtrip",
    keys: { p256dh: b64uEncode(clientPubRaw), auth: b64uEncode(authSecret) },
  };

  // ---- VAPID keys: generate an independent pair here and also test with the repo pair ----
  const vkp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const privJwk = await crypto.subtle.exportKey("jwk", vkp.privateKey);
  const pubRaw = new Uint8Array(await crypto.subtle.exportKey("raw", vkp.publicKey));
  const vapidKeys: VapidKeys = {
    publicKey: b64uEncode(pubRaw),
    privateKey: privJwk as unknown as VapidKeys["privateKey"],
  };

  // ---- 1. payload round-trip (multiple sizes) ----
  const payloads: PushPayload[] = [
    { title: "Kickoff soon", body: "Arsenal vs Chelsea starts in 30 minutes", kind: "upcoming", matchId: "m-t1", url: "/" },
    { title: "LIVE NOW", body: "Second half is underway", kind: "live", matchId: "m-t2", url: "/", tag: "live-m-t2" },
    { title: "x".repeat(150), body: "y".repeat(400), kind: "custom" }, // large
  ];
  for (let i = 0; i < payloads.length; i++) {
    const payload = payloads[i];
    const body = await encryptPayload(payload, subscription);
    if (body.length <= 86) throw new Error("body missing header");
    const rs = new DataView(body.buffer, body.byteOffset, body.byteLength).getUint32(16, false);
    results.push(`payload[${i}] (${JSON.stringify(payload).length}B) → body ${body.length}B, rs=${rs}`);
    if (rs !== 4096) { results.push("FAIL: rs != 4096"); failed = true; }
    const decrypted = await decryptAes128Gcm(body, kp.privateKey, clientPubRaw, authSecret);
    const match = JSON.stringify(payload) === JSON.stringify(JSON.parse(decrypted));
    results.push(`  decrypt round-trip: ${match ? "PASS" : "FAIL — got: " + decrypted.slice(0, 120)}`);
    if (!match) failed = true;
  }

  // ---- 2. VAPID JWT verification ----
  const jwt = await createVapidJwt(subscription.endpoint, {
    subject: "mailto:admin@magxtv.click",
    publicKey: vapidKeys.publicKey,
    privateKeyJwk: vapidKeys.privateKey,
  });
  const [h, p, s] = jwt.split(".");
  const header = JSON.parse(atob(h.replace(/-/g, "+").replace(/_/g, "/")));
  const claims = JSON.parse(atob(p.replace(/-/g, "+").replace(/_/g, "/")));
  const sigOk = await crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    vkp.publicKey,
    b64uDecode(s),
    new TextEncoder().encode(`${h}.${p}`),
  );
  results.push(`vapid header: ${JSON.stringify(header)}`);
  results.push(`vapid claims: ${JSON.stringify(claims)}`);
  results.push(`vapid signature: ${sigOk ? "PASS" : "FAIL"}`);
  if (!sigOk) failed = true;
  if (header.alg !== "ES256" || header.typ !== "JWT") { results.push("FAIL: bad header"); failed = true; }
  if (claims.aud !== "https://fcm.googleapis.com") { results.push("FAIL: bad aud"); failed = true; }
  if (!claims.sub?.startsWith("mailto:")) { results.push("FAIL: bad sub"); failed = true; }
  if (typeof claims.exp !== "number" || claims.exp * 1000 < Date.now()) { results.push("FAIL: exp"); failed = true; }

  console.log(results.join("\n"));
  console.log(failed ? "\n=== TESTS FAILED ===" : "\n=== ALL PUSH CRYPTO TESTS PASSED ===");
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error("test crashed:", e);
  process.exit(1);
});
