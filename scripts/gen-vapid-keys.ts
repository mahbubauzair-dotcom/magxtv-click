/**
 * Generates a fresh P-256 VAPID keypair for Web Push.
 *
 *   bun scripts/gen-vapid-keys.ts            # writes private/vapid.json
 *   bun scripts/gen-vapid-keys.ts --stdout   # print only, write nothing
 *
 * The private key never leaves your machine — put the JSON into
 * `wrangler secret put VAPID_PRIVATE_JWK_JSON` for production and keep the
 * file out of version control (private/ is git-ignored).
 */

interface PrivateJwk {
  kty: "EC";
  crv: "P-256";
  d: string;
  x: string;
  y: string;
}

function b64u(bytes: ArrayBuffer | Uint8Array): string {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = "";
  for (const x of b) bin += String.fromCharCode(x);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function main() {
  const kp = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
    "deriveBits",
  ]);
  const priv = (await crypto.subtle.exportKey("jwk", kp.privateKey)) as PrivateJwk;
  const pubRaw = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));

  const privateJwk: PrivateJwk = { kty: "EC", crv: "P-256", d: priv.d, x: priv.x, y: priv.y };
  const publicB64u = b64u(pubRaw);

  console.log("VAPID_PUBLIC_KEY (safe to embed / put in env):\n");
  console.log(`  ${publicB64u}\n`);
  console.log("VAPID_PRIVATE_JWK_JSON (keep secret):\n");
  console.log(`  ${JSON.stringify(privateJwk)}\n`);

  if (process.argv.includes("--stdout")) return;

  const { writeFileSync, mkdirSync } = await import("node:fs");
  mkdirSync("private", { recursive: true });
  writeFileSync("private/vapid.json", JSON.stringify(privateJwk, null, 2) + "\n");
  console.log("Wrote private/vapid.json (git-ignored). Server picks it up automatically in dev.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
