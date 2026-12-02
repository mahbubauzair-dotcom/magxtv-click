import { NextRequest, NextResponse } from "next/server";
import { getPushStore } from "@/lib/store/push-store";

export const dynamic = "force-dynamic";

export async function GET() {
  const store = await getPushStore();
  const all = await store.list();
  return NextResponse.json(
    {
      totalSubscriptions: all.length,
      lastSeen: all.map((s) => ({ id: s.id, createdAt: s.createdAt, lastSeen: s.lastSeen })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
