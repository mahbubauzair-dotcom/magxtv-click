import { NextResponse } from "next/server";
import { getProvider } from "@/lib/matches/provider";

export const dynamic = "force-dynamic";

export async function GET() {
  const now = Date.now();
  const matches = getProvider().getMatches(now);
  return NextResponse.json(
    { now, matches },
    { headers: { "Cache-Control": "no-store" } },
  );
}
