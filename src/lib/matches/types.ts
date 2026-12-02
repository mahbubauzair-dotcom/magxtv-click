// MAGXTV — shared match domain types
// These types are shared between the Next.js site (src/) and the
// notifier cron worker (notifier/) via relative imports.

export type SportId =
  | "football"
  | "cricket"
  | "basketball"
  | "tennis"
  | "ufc"
  | "hockey"
  | "volleyball"
  | "esports";

export const SPORT_IDS: SportId[] = [
  "football",
  "cricket",
  "basketball",
  "tennis",
  "ufc",
  "hockey",
  "volleyball",
  "esports",
];

export const SPORT_LABEL: Record<SportId, string> = {
  football: "Football",
  cricket: "Cricket",
  basketball: "Basketball",
  tennis: "Tennis",
  ufc: "UFC",
  hockey: "Hockey",
  volleyball: "Volleyball",
  esports: "eSports",
};

export type MatchStatus = "upcoming" | "live" | "finished";

export interface Match {
  /** Stable id — used for notification de-duplication. Format: m-YYYYMMDD-NN */
  id: string;
  sport: SportId;
  competition: string;
  home: string;
  away: string;
  /** Kickoff epoch ms (UTC) */
  kickoff: number;
  status: MatchStatus;
  /** Live: minutes elapsed (display), e.g. 63 */
  minute?: number;
  scoreHome?: number;
  scoreAway?: number;
  /** Expected match duration in minutes (football 105 incl. HT, boxing/UFC vary) */
  durationMin: number;
}

/**
 * Provider adapter contract.
 * v1 ships a deterministic built-in rolling schedule.
 * Real APIs (API-Sports, TheSportsDB, LiveScore-style) can be plugged in later
 * by implementing getMatches() and registering the provider in provider.ts —
 * no other code (site, notifier, dedup logic) needs to change.
 */
export interface MatchProvider {
  readonly name: string;
  /** Return matches for a window around `now` (epoch ms), sorted by kickoff. */
  getMatches(now: number): Match[];
}
