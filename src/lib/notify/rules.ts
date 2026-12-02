// MAGXTV — notification trigger rules (pure, shared by site API and notifier worker).
//
// Policy (v1): 30-min kickoff heads-up + instant "just went live" alert,
// de-duplicated per (matchId, kind) via the push store.

import { Match } from "../matches/types";

export type NotifyKind = "upcoming" | "live";

export interface NotifyEvent {
  match: Match;
  kind: NotifyKind;
}

const UPCOMING_WINDOW_MS = 31 * 60_000; // fire when kickoff is within 31..29 min
const LIVE_WINDOW_MS = 2 * 60_000; // fire within the first 2 minutes of play

export function computeNotifyEvents(matches: Match[], now: number): NotifyEvent[] {
  const events: NotifyEvent[] = [];
  for (const m of matches) {
    if (m.status === "upcoming") {
      const dt = m.kickoff - now;
      if (dt <= UPCOMING_WINDOW_MS && dt >= 29 * 60_000) {
        events.push({ match: m, kind: "upcoming" });
      }
    } else if (m.status === "live") {
      const elapsed = now - m.kickoff;
      if (elapsed >= 0 && elapsed <= LIVE_WINDOW_MS) {
        events.push({ match: m, kind: "live" });
      }
    }
  }
  return events;
}

export function notificationCopy(m: Match, kind: NotifyKind): { title: string; body: string; tag: string; url: string } {
  const vs = `${m.home} vs ${m.away}`;
  if (kind === "upcoming") {
    return {
      title: `Kickoff in 30 minutes — ${m.competition}`,
      body: `${vs}. Get ready to watch live.`,
      tag: `magxtv-upcoming-${m.id}`,
      url: "/",
    };
  }
  return {
    title: `LIVE NOW — ${m.competition}`,
    body: `${vs} is underway. Watch it live.`,
    tag: `magxtv-live-${m.id}`,
    url: "/",
  };
}

export function dedupKey(m: Match, kind: NotifyKind): string {
  return `${m.id}:${kind}`;
}
