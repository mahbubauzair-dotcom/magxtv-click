// MAGXTV — VAPID application server keys.
//
// The public key is embedded in the page and used by the browser's
// pushManager.subscribe({ applicationServerKey }) — it is safe to expose.
//
// The private JWK signs the VAPID JWT on every send and is NOT stored in
// this repository. Resolution order:
//   1. explicit overrides (notifier worker / tests)
//   2. VAPID_PRIVATE_JWK_JSON env var (production secret on Cloudflare)
//   3. private/vapid.json — git-ignored local dev file
//
// Generate a keypair with:  bun scripts/gen-vapid-keys.ts

import { VapidKeys } from "./webpush";

export const VAPID_PUBLIC_KEY =
  "BApe_oqFy-uGhiGflHq65jxLZ8wp3Z7ef_Fk7etWm6SQcBcAbK5EXJx0-b7akAt9PI4rI3ZyFYWNKB-uzN_DU1A";

export const VAPID_SUBJECT = "mailto:admin@magxtv.click";

async function readLocalPrivateJwk(): Promise<string | null> {
  // Dynamic import so bundling for Cloudflare Workers (no node:fs) stays safe
  // when the local file fallback is never used there.
  try {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    return readFileSync(join(process.cwd(), "private", "vapid.json"), "utf8");
  } catch {
    return null;
  }
}

/** Resolve VAPID options, preferring env overrides when present. */
export async function getVapid(
  overrides?: { publicKey?: string; privateKeyJwk?: string; subject?: string },
): Promise<{ publicKey: string; privateKeyJwk: VapidKeys["privateKey"]; subject: string }> {
  let privateKeyJwk: VapidKeys["privateKey"] | null = null;

  if (overrides?.privateKeyJwk) {
    privateKeyJwk = JSON.parse(overrides.privateKeyJwk) as VapidKeys["privateKey"];
  } else {
    const raw = process.env.VAPID_PRIVATE_JWK_JSON || (await readLocalPrivateJwk());
    if (!raw) {
      throw new Error(
        "VAPID private key not configured. Set VAPID_PRIVATE_JWK_JSON (env/secret) or create the git-ignored private/vapid.json via `bun scripts/gen-vapid-keys.ts`.",
      );
    }
    privateKeyJwk = JSON.parse(raw) as VapidKeys["privateKey"];
  }

  return {
    publicKey: overrides?.publicKey || process.env.VAPID_PUBLIC_KEY || VAPID_PUBLIC_KEY,
    privateKeyJwk,
    subject: overrides?.subject || process.env.VAPID_SUBJECT || VAPID_SUBJECT,
  };
}
