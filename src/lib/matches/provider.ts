// MAGXTV — provider registry.
// Single source of truth for match data, imported by both the Next.js site
// (API routes) and the notifier cron worker (relative import — no Next deps).

import { MatchProvider } from "./types";
import { BuiltinScheduleProvider } from "./builtin-provider";

export function getProvider(): MatchProvider {
  // v1: deterministic built-in schedule.
  // To plug a real API later, add e.g. ApiSportsProvider here behind an env flag:
  //   if (process.env.SPORTS_API_PROVIDER === "apisports") return new ApiSportsProvider();
  return new BuiltinScheduleProvider();
}

export * from "./types";
