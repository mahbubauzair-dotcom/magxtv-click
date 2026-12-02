// MAGXTV — push subscription store.
// Dev (node): JSON file at db/push-store.json.
// Production (Cloudflare Workers): MAGXTV_KV namespace binding.
// One interface, chosen automatically at runtime.

import { createHash } from "node:crypto";

export interface StoredSub {
  id: string; // sha256(endpoint) hex, first 24 chars
  endpoint: string;
  keys: { p256dh: string; auth: string };
  userAgent?: string;
  createdAt: number;
  lastSeen: number;
}

export interface PushStore {
  upsert(input: { endpoint: string; keys: { p256dh: string; auth: string }; userAgent?: string }): Promise<StoredSub>;
  remove(endpoint: string): Promise<void>;
  list(): Promise<StoredSub[]>;
  /** Returns true only the first time a key is marked (notification de-dup). */
  markSentOnce(key: string, ttlSeconds?: number): Promise<boolean>;
}

export function subId(endpoint: string): string {
  return createHash("sha256").update(endpoint).digest("hex").slice(0, 24);
}

// ---------------- KV store (production) ----------------

interface KvLike {
  get(key: string): Promise<string | null>;
  get(key: string, opts: { type: "json" }): Promise<unknown>;
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
  list(opts?: { prefix?: string }): Promise<{ keys: { name: string }[] }>;
}

export class KvPushStore implements PushStore {
  constructor(private kv: KvLike) {}

  async upsert(input: { endpoint: string; keys: { p256dh: string; auth: string }; userAgent?: string }): Promise<StoredSub> {
    const id = subId(input.endpoint);
    const existing = (await this.kv.get(`sub:${id}`, { type: "json" })) as StoredSub | null;
    const rec: StoredSub = {
      id,
      endpoint: input.endpoint,
      keys: input.keys,
      userAgent: input.userAgent,
      createdAt: existing?.createdAt ?? Date.now(),
      lastSeen: Date.now(),
    };
    await this.kv.put(`sub:${id}`, JSON.stringify(rec));
    return rec;
  }

  async remove(endpoint: string): Promise<void> {
    await this.kv.delete(`sub:${subId(endpoint)}`);
  }

  async list(): Promise<StoredSub[]> {
    const out: StoredSub[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.kv.list({ prefix: "sub:" });
      for (const k of page.keys) {
        const raw = await this.kv.get(k.name, { type: "json" });
        if (raw) out.push(raw as StoredSub);
      }
      cursor = undefined; // single-page fine at v1 scale
    } while (cursor);
    return out;
  }

  async markSentOnce(key: string, ttlSeconds = 172800): Promise<boolean> {
    const k = `sent:${key}`;
    const existing = await this.kv.get(k);
    if (existing) return false;
    await this.kv.put(k, String(Date.now()), { expirationTtl: ttlSeconds });
    return true;
  }
}

// ---------------- file store (dev) ----------------

const FILE = "db/push-store.json";

interface FileShape {
  subs: Record<string, StoredSub>;
  sent: Record<string, number>;
}

class FilePushStore implements PushStore {
  private cache: FileShape | null = null;

  private async load(): Promise<FileShape> {
    if (this.cache) return this.cache;
    try {
      const { readFile } = await import("node:fs/promises");
      const raw = await readFile(FILE, "utf8");
      this.cache = JSON.parse(raw) as FileShape;
    } catch {
      this.cache = { subs: {}, sent: {} };
    }
    return this.cache;
  }

  private async save(): Promise<void> {
    if (!this.cache) return;
    const { mkdir, writeFile } = await import("node:fs/promises");
    await mkdir("db", { recursive: true });
    await writeFile(FILE, JSON.stringify(this.cache, null, 2), "utf8");
  }

  async upsert(input: { endpoint: string; keys: { p256dh: string; auth: string }; userAgent?: string }): Promise<StoredSub> {
    const data = await this.load();
    const id = subId(input.endpoint);
    const prev = data.subs[id];
    const rec: StoredSub = {
      id,
      endpoint: input.endpoint,
      keys: input.keys,
      userAgent: input.userAgent,
      createdAt: prev?.createdAt ?? Date.now(),
      lastSeen: Date.now(),
    };
    data.subs[id] = rec;
    await this.save();
    return rec;
  }

  async remove(endpoint: string): Promise<void> {
    const data = await this.load();
    delete data.subs[subId(endpoint)];
    await this.save();
  }

  async list(): Promise<StoredSub[]> {
    const data = await this.load();
    return Object.values(data.subs);
  }

  async markSentOnce(key: string, ttlSeconds = 172800): Promise<boolean> {
    const data = await this.load();
    if (data.sent[key]) {
      // TTL cleanup
      if (Date.now() - data.sent[key] > ttlSeconds * 1000) delete data.sent[key];
      else return false;
    }
    data.sent[key] = Date.now();
    await this.save();
    return true;
  }
}

// ---------------- resolver ----------------

export async function getPushStore(): Promise<PushStore> {
  try {
    // Only available under @opennextjs/cloudflare runtime (production worker)
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = getCloudflareContext() as unknown as { env: Record<string, KvLike | undefined> };
    if (env?.MAGXTV_KV) return new KvPushStore(env.MAGXTV_KV);
  } catch {
    // dev — fall through to file store
  }
  return new FilePushStore();
}
