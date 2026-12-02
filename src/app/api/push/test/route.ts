import { NextRequest, NextResponse } from "next/server";
import { broadcast } from "@/lib/notify/send";
import { computeNotifyEvents } from "@/lib/notify/rules";
import { getProvider } from "@/lib/matches/provider";

export const dynamic = "force-dynamic";

/**
 * Send a test notification to every registered subscription.
 * If ADMIN_TOKEN is configured, requests must send header `x-admin-token`.
 * A `?sample=live` variant sends a realistic "live now" sample from the
 * current schedule instead of the generic test message.
 */
export async function POST(req: NextRequest) {
  const adminToken = process.env.ADMIN_TOKEN;
  if (adminToken && req.headers.get("x-admin-token") !== adminToken) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const sample = new URL(req.url).searchParams.get("sample");
  let payload: { title: string; body: string; tag?: string; url?: string; kind?: "upcoming" | "live" | "custom" };
  if (sample === "live" || sample === "upcoming") {
    const kind = sample;
    const now = Date.now();
    const matches = getProvider().getMatches(now);
    const events = computeNotifyEvents(
      matches.map((m) => (kind === "live" ? { ...m, status: "live" as const, kickoff: now - 30_000 } : { ...m, status: "upcoming" as const, kickoff: now + 30 * 60_000 })),
      now,
    );
    const ev = events[0];
    if (!ev) {
      payload = { title: "MAGXTV test alert", body: "No sample fixture available right now.", url: "/", kind: "custom" };
    } else {
      payload =
        kind === "live"
          ? { title: `LIVE NOW — ${ev.match.competition}`, body: `${ev.match.home} vs ${ev.match.away} is underway. Watch it live.`, tag: `magxtv-live-${ev.match.id}`, url: "/", kind: "live" }
          : { title: `Kickoff in 30 minutes — ${ev.match.competition}`, body: `${ev.match.home} vs ${ev.match.away}. Get ready to watch live.`, tag: `magxtv-upcoming-${ev.match.id}`, url: "/", kind: "upcoming" };
    }
  } else {
    payload = {
      title: "MAGXTV notifications enabled",
      body: "You will get an alert 30 minutes before kickoff and the moment a match goes live.",
      url: "/",
      kind: "custom",
    };
  }

  const result = await broadcast(payload);
  return NextResponse.json({ ok: true, payload, ...result });
}
