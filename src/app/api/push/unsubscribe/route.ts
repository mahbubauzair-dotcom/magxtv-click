import { NextRequest, NextResponse } from "next/server";
import { getPushStore } from "@/lib/store/push-store";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  let body: { endpoint?: string };
  try {
    body = (await req.json()) as { endpoint?: string };
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }
  if (!body.endpoint) {
    return NextResponse.json({ error: "endpoint is required" }, { status: 400 });
  }
  const store = await getPushStore();
  await store.remove(body.endpoint);
  const all = await store.list();
  return NextResponse.json({ ok: true, totalSubscriptions: all.length });
}
