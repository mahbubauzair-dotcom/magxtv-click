// MAGXTV — Web Push sender, pure WebCrypto (RFC 8291 + RFC 8188 aes128gcm + RFC 8292 VAPID).
//
// Runs unchanged in: Bun (dev), Node 19+, and Cloudflare Workers (production).
// No Node-crypto dependency — everything uses globalThis.crypto.subtle.

export interface PushSubscriptionLike {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface PushPayload {
  title: string;
  body: string;
  tag?: string;
  /** URL to open on notification click */
  url?: string;
  /** stable match id — lets the SW coalesce notifications */
  matchId?: string;
  kind?: "upcoming" | "live" | "custom";
}

export interface VapidKeys {
  /** b64url of the uncompressed P-256 public key (65 bytes) */
  publicKey: string;
  /** JWK of the private key */
  privateKey: { kty: "EC"; crv: "P-256"; d: string; x: string; y: string };
}

// ---------- encoding helpers ----------

function b64uDecode(s: string): Uint8Array {
  let t = s.replace(/-/g, "+").replace(/_/g, "/");
  while (t.length % 4 !== 0) t += "=";
  const bin = atob(t);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function b64uEncode(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function utf8(s: string): Uint8Array {
  return new TextEncoder().encode(s);
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

// ---------- HKDF ----------

async function hkdf(ikm: Uint8Array, salt: Uint8Array, info: Uint8Array, bits: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", ikm as unknown as BufferSource, "HKDF", false, ["deriveBits"]);
  const derived = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: salt as unknown as BufferSource, info: info as unknown as BufferSource },
    key,
    bits,
  );
  return new Uint8Array(derived);
}

// ---------- VAPID (RFC 8292) ----------

function jwtB64(obj: unknown): string {
  return b64uEncode(utf8(JSON.stringify(obj)));
}

export interface VapidOptions {
  subject: string; // "mailto:admin@magxtv.click"
  publicKey: string; // b64url uncompressed
  privateKeyJwk: VapidKeys["privateKey"];
  /** token lifetime seconds (default 12h, max allowed 24h) */
  ttlClaims?: number;
}

export async function createVapidJwt(endpoint: string, opts: VapidOptions, now = Date.now()): Promise<string> {
  const aud = new URL(endpoint).origin;
  const header = { typ: "JWT", alg: "ES256" };
  const claims = {
    aud,
    exp: Math.floor(now / 1000) + (opts.ttlClaims ?? 12 * 3600),
    sub: opts.subject,
  };
  const signingInput = `${jwtB64(header)}.${jwtB64(claims)}`;
  const key = await crypto.subtle.importKey(
    "jwk",
    opts.privateKeyJwk as unknown as JsonWebKey,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const sig = new Uint8Array(
    await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, utf8(signingInput) as unknown as BufferSource),
  );
  return `${signingInput}.${b64uEncode(sig)}`;
}

// ---------- aes128gcm payload encryption (RFC 8188 §2 + RFC 8291 §3.3) ----------

const RS = 4096;
const PAD_TO = 140; // obfuscated payload size (payload bytes + delimiter + zero padding)

export async function encryptPayload(
  payload: PushPayload,
  subscription: PushSubscriptionLike,
): Promise<Uint8Array> {
  const clientPubRaw = b64uDecode(subscription.keys.p256dh); // 65 bytes, 0x04...
  const authSecret = b64uDecode(subscription.keys.auth); // 16 bytes
  if (clientPubRaw.length !== 65 || clientPubRaw[0] !== 0x04) {
    throw new Error("invalid p256dh key");
  }

  // 1. ephemeral server keypair
  const kp = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const serverPubRaw = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey)); // 65 bytes

  // 2. ECDH shared secret (X coordinate, 32 bytes)
  const clientPubKey = await crypto.subtle.importKey(
    "raw",
    clientPubRaw as unknown as BufferSource,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: "ECDH", public: clientPubKey }, kp.privateKey, 256),
  );

  // 3. IKM = HKDF(salt=auth_secret, ikm=ecdh_secret,
  //               info="WebPush: info" || 0x00 || client_pub || server_pub, 32)
  const ikm = await hkdf(
    ecdhSecret,
    authSecret,
    concat(utf8("WebPush: info"), new Uint8Array(1), clientPubRaw, serverPubRaw),
    256,
  );

  // 4. salt + CEK + nonce
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(ikm, salt, concat(utf8("Content-Encoding: aes128gcm"), new Uint8Array(1)), 128);
  const nonce = await hkdf(ikm, salt, concat(utf8("Content-Encoding: nonce"), new Uint8Array(1)), 96);

  // 5. record = payload || 0x02 (delimiter) || 0x00 padding ; data+delimiter <= rs-16
  const content = utf8(JSON.stringify(payload));
  if (content.length + 1 > RS - 16) throw new Error("payload too large");
  const padded = Math.max(PAD_TO, content.length + 1);
  const record = new Uint8Array(padded);
  record.set(content, 0);
  record[content.length] = 0x02; // padding delimiter = last non-zero octet

  // 6. AEAD_AES_128_GCM, single record (SEQ = 0 → nonce unchanged)
  const aesKey = await crypto.subtle.importKey("raw", cek as unknown as BufferSource, "AES-GCM", false, ["encrypt"]);
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce as unknown as BufferSource, tagLength: 128 }, aesKey, record as unknown as BufferSource),
  );

  // 7. header: salt(16) || rs(4 BE) || idlen(1) || keyid(server pubkey 65)
  const header = new Uint8Array(16 + 4 + 1 + serverPubRaw.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, RS, false);
  header[20] = serverPubRaw.length;
  header.set(serverPubRaw, 21);

  return concat(header, cipher);
}

// ---------- high-level send ----------

export interface SendResult {
  ok: boolean;
  status: number;
  /** true when the subscription is gone and should be removed (404/410) */
  gone: boolean;
  error?: string;
}

export async function sendNotification(
  subscription: PushSubscriptionLike,
  payload: PushPayload,
  vapid: VapidOptions & { ttlSeconds?: number },
): Promise<SendResult> {
  try {
    const [jwt, body] = await Promise.all([
      createVapidJwt(subscription.endpoint, vapid),
      encryptPayload(payload, subscription),
    ]);
    const res = await fetch(subscription.endpoint, {
      method: "POST",
      headers: {
        // TTL is required by the Web Push protocol
        TTL: String(vapid.ttlSeconds ?? 4 * 3600),
        Urgency: "high",
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        Authorization: `vapid t=${jwt}, k=${vapid.publicKey}`,
      },
      body: body as unknown as BufferSource,
    });
    if (res.ok) return { ok: true, status: res.status, gone: false };
    const gone = res.status === 404 || res.status === 410;
    return { ok: false, status: res.status, gone, error: `push service responded ${res.status}` };
  } catch (err) {
    return { ok: false, status: 0, gone: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export { b64uEncode, b64uDecode };
