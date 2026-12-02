import { NextRequest, NextResponse } from "next/server";
import { getPushStore } from "@/lib/store/push-store";

export const dynamic = "force-dynamic";

interface SubscribeBody {
  subscription?: {
    endpoint?: string;
    keys?: { p256dh?: string; auth?: string };
  };
}

export async function POST(req: NextRequest) {
  let body: SubscribeBody;
  try {
    body = (await req.json()) as SubscribeBody;
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const sub = body.subscription;
  const keys = sub?.keys;
  if (!sub?.endpoint || !keys?.p256dh || !keys?.auth) {
    return NextResponse.json(
      { error: "subscription.endpoint and subscription.keys.{p256dh,auth} are required" },
      { status: 400 },
    );
  }

  const store = await getPushStore();
  const saved = await store.upsert({
    endpoint: sub.endpoint,
    keys: { p256dh: keys.p256dh, auth: keys.auth },
    userAgent: req.headers.get("user-agent") ?? undefined,
  });
  const all = await store.list();

  return NextResponse.json({
    ok: true,
    id: saved.id,
    totalSubscriptions: all.length,
  });
}
