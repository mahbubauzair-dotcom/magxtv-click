// MAGXTV — deterministic built-in rolling schedule provider (v1).
//
// Produces a realistic, self-consistent fixture list for today ± 1 day so the
// product works end-to-end (live grid with evolving scores, upcoming schedule,
// notification triggers) without any external API. Fully deterministic per UTC
// date seed, so the Next.js site and the notifier cron worker independently
// compute the SAME matches.
//
// Swap in a real API by implementing MatchProvider — see src/lib/matches/types.ts.

import {
  Match,
  MatchProvider,
  SportId,
} from "./types";

interface FixtureTemplate {
  sport: SportId;
  competition: string;
  teams: string[];
  durationMin: number;
  /** how many fixtures of this template per day (weight) */
  perDay: number;
}

const TEMPLATES: FixtureTemplate[] = [
  {
    sport: "football",
    competition: "Premier League",
    teams: ["Man City", "Arsenal", "Liverpool", "Chelsea", "Tottenham", "Man United", "Newcastle", "Aston Villa", "Brighton", "West Ham"],
    durationMin: 105,
    perDay: 4,
  },
  {
    sport: "football",
    competition: "La Liga",
    teams: ["Real Madrid", "Barcelona", "Atletico Madrid", "Sevilla", "Real Sociedad", "Villarreal", "Betis", "Valencia", "Getafe", "Athletic Bilbao"],
    durationMin: 105,
    perDay: 3,
  },
  {
    sport: "football",
    competition: "Champions League",
    teams: ["Real Madrid", "Bayern Munich", "PSG", "Inter Milan", "Man City", "Arsenal", "Barcelona", "Dortmund", "Napoli", "Porto"],
    durationMin: 105,
    perDay: 2,
  },
  {
    sport: "football",
    competition: "Serie A",
    teams: ["Inter Milan", "Juventus", "AC Milan", "Napoli", "Roma", "Lazio", "Atalanta", "Fiorentina"],
    durationMin: 105,
    perDay: 2,
  },
  {
    sport: "cricket",
    competition: "T20I Series",
    teams: ["Pakistan", "Australia", "India", "England", "South Africa", "New Zealand", "Sri Lanka", "West Indies"],
    durationMin: 200,
    perDay: 2,
  },
  {
    sport: "basketball",
    competition: "NBA",
    teams: ["Lakers", "Celtics", "Warriors", "Bucks", "Heat", "Nuggets", "Suns", "Knicks", "76ers", "Cavaliers"],
    durationMin: 150,
    perDay: 3,
  },
  {
    sport: "tennis",
    competition: "ATP Masters",
    teams: ["Alcaraz", "Sinner", "Djokovic", "Medvedev", "Zverev", "Rune", "Fritz", "Tsitsipas"],
    durationMin: 160,
    perDay: 2,
  },
  {
    sport: "ufc",
    competition: "UFC Fight Night",
    teams: ["Pereira", "Makhachev", "Topuria", "Volkanovski", "O'Malley", "Du Plessis", "Edwards", "Aspinall"],
    durationMin: 180,
    perDay: 1,
  },
  {
    sport: "hockey",
    competition: "NHL",
    teams: ["Bruins", "Maple Leafs", "Rangers", "Avalanche", "Oilers", "Panthers", "Stars", "Lightning"],
    durationMin: 165,
    perDay: 2,
  },
  {
    sport: "volleyball",
    competition: "Nations League",
    teams: ["Poland", "Italy", "Brazil", "Japan", "USA", "France", "Slovenia", "Argentina"],
    durationMin: 120,
    perDay: 1,
  },
  {
    sport: "esports",
    competition: "CS2 Major",
    teams: ["NAVI", "FaZe", "Vitality", "G2", "Spirit", "MOUZ", "Astralis", "Liquid"],
    durationMin: 180,
    perDay: 2,
  },
];

// ---- deterministic PRNG (mulberry32) ----
function hashStr(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function utcDateKey(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}${m}${day}`;
}

function pickUniqueTeams(rand: () => number, teams: string[], n: number): string[] {
  const pool = [...teams];
  const out: string[] = [];
  while (out.length < n && pool.length > 0) {
    const i = Math.floor(rand() * pool.length);
    out.push(pool.splice(i, 1)[0]);
  }
  return out;
}

/** Fixtures for one UTC date. Deterministic per date key. */
function fixturesForDate(dateKey: string): Match[] {
  const rand = mulberry32(hashStr("magxtv-" + dateKey));
  const base = Date.UTC(
    Number(dateKey.slice(0, 4)),
    Number(dateKey.slice(4, 6)) - 1,
    Number(dateKey.slice(6, 8)),
  );
  const total = TEMPLATES.reduce((s, t) => s + t.perDay, 0); // 24
  const out: Match[] = [];
  let idx = 0;
  for (const t of TEMPLATES) {
    for (let k = 0; k < t.perDay; k++) {
      const slot = idx / total; // 0..1 spread across the UTC day
      let minuteOfDay = 8 * 60 + slot * 15 * 60 + (rand() * 40 - 20);
      minuteOfDay = Math.max(5 * 60, Math.min(23 * 60 + 30, minuteOfDay));
      const kickoff = base + Math.round(minuteOfDay) * 60_000;
      const pairs = pickUniqueTeams(rand, t.teams, 2);
      out.push({
        id: `m-${dateKey}-${String(idx).padStart(2, "0")}`,
        sport: t.sport,
        competition: t.competition,
        home: pairs[0],
        away: pairs[1],
        kickoff,
        status: "upcoming",
        durationMin: t.durationMin,
      });
      idx++;
    }
  }
  out.sort((a, b) => a.kickoff - b.kickoff);
  return out;
}

/** Pseudo score state for a live/finished match. Deterministic per (id, minute). */
function scoreFor(match: Match, now: number): { scoreHome: number; scoreAway: number; minute: number } {
  const elapsed = Math.max(0, Math.floor((now - match.kickoff) / 60_000));
  const displayMinute = Math.min(elapsed, match.durationMin);
  // Score grows in bursts: one "event window" per ~8 minutes.
  const windows = Math.floor(displayMinute / 8);
  const rand = mulberry32(hashStr(match.id + ":score"));
  let sh = 0;
  let sa = 0;
  // Pre-generate the full event plan once per match id (deterministic)
  const planHome = 1 + Math.floor(rand() * 4); // 1..4 total goals
  const planAway = Math.floor(rand() * 3); // 0..2
  const planMinH: number[] = [];
  const planMinA: number[] = [];
  for (let i = 0; i < planHome; i++) planMinH.push(Math.floor(rand() * match.durationMin * 0.92));
  for (let i = 0; i < planAway; i++) planMinA.push(Math.floor(rand() * match.durationMin * 0.92));
  void windows;
  for (const m of planMinH) if (displayMinute >= m) sh++;
  for (const m of planMinA) if (displayMinute >= m) sa++;
  return { scoreHome: sh, scoreAway: sa, minute: displayMinute };
}

export class BuiltinScheduleProvider implements MatchProvider {
  readonly name = "builtin-rolling-schedule";

  getMatches(now: number): Match[] {
    const out: Match[] = [];
    const d = new Date(now);
    // yesterday (finished tail), today, tomorrow
    for (const offset of [-1, 0, 1]) {
      const day = new Date(d.getTime() + offset * 86_400_000);
      out.push(...fixturesForDate(utcDateKey(day)));
    }
    const windowStart = now - 6 * 86_400_000 / 24; // drop finished older than 6h
    const result: Match[] = [];
    for (const m of out) {
      const end = m.kickoff + m.durationMin * 60_000;
      if (now < m.kickoff) {
        if (now - m.kickoff < 36 * 3600_000) {
          result.push({ ...m, status: "upcoming" });
        }
      } else if (now < end) {
        const s = scoreFor(m, now);
        result.push({
          ...m,
          status: "live",
          minute: s.minute,
          scoreHome: s.scoreHome,
          scoreAway: s.scoreAway,
        });
      } else {
        if (end >= windowStart) {
          const s = scoreFor(m, end);
          result.push({
            ...m,
            status: "finished",
            minute: m.durationMin,
            scoreHome: s.scoreHome,
            scoreAway: s.scoreAway,
          });
        }
      }
    }
    result.sort((a, b) => a.kickoff - b.kickoff);
    return result;
  }
}
