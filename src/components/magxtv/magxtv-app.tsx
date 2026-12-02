"use client";

// MAGXTV — single-page app: hero, live grid, schedule with sport filters,
// notification opt-in, footer. Data refreshes every 30s.

import { useMemo, useState } from "react";
import { BellRing, BellOff, CalendarDays, Loader2, PlayCircle, Radio, Tv, Zap, AlertTriangle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SPORT_IDS, SPORT_LABEL, Match, SportId } from "@/lib/matches/types";
import { useMatches } from "./use-matches";
import { usePush } from "./use-push";
import { ChannelsView } from "./channels-view";

// ---------- formatting helpers ----------

function fmtTime(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function dayLabel(ms: number, now: number): string {
  const d = new Date(ms);
  const n = new Date(now);
  const sameDay = d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
  if (sameDay) return "Today";
  const tmr = new Date(now + 86_400_000);
  if (d.getFullYear() === tmr.getFullYear() && d.getMonth() === tmr.getMonth() && d.getDate() === tmr.getDate()) return "Tomorrow";
  return d.toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" });
}

function countdown(ms: number, now: number): string {
  const diff = ms - now;
  if (diff <= 0) return "starting";
  const m = Math.floor(diff / 60_000);
  if (m < 1) return "starting now";
  if (m < 60) return `in ${m}m`;
  const h = Math.floor(m / 60);
  return `in ${h}h ${m % 60}m`;
}

// ---------- live match card ----------

function LiveCard({ match, driftMin }: { match: Match; driftMin: number }) {
  const minute = Math.min((match.minute ?? 0) + driftMin, match.durationMin);
  const phase = minute > match.durationMin * 0.7 ? "closing stages" : minute > match.durationMin * 0.4 ? "2nd half" : "1st half";
  return (
    <div className="glass rounded-2xl p-4 transition-colors hover:border-[var(--theme-c)]/40">
      <div className="flex items-center justify-between gap-2 text-xs text-ink-3">
        <span className="truncate">{match.competition}</span>
        <span className="flex items-center gap-1.5 whitespace-nowrap font-medium text-[var(--theme-c)]">
          <span className="live-dot" aria-hidden />
          LIVE {minute}&prime;
        </span>
      </div>
      <div className="mt-3 flex items-center justify-between gap-3">
        <div className="min-w-0 text-right">
          <div className="truncate font-semibold">{match.home}</div>
          <div className="mt-1 truncate font-semibold">{match.away}</div>
        </div>
        <div className="score-glow shrink-0 text-3xl font-bold tabular-nums">
          {match.scoreHome ?? 0}
          <span className="mx-1.5 text-white/30">:</span>
          {match.scoreAway ?? 0}
        </div>
      </div>
      <div className="mt-3 text-[11px] text-ink-4">{phase} · updates automatically</div>
    </div>
  );
}

// ---------- schedule row ----------

function ScheduleRow({ match, now }: { match: Match; now: number }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-white/5 bg-white/[0.02] px-3 py-2.5 transition-colors hover:bg-white/[0.05]">
      <div className="w-14 shrink-0 text-center">
        <div className="text-sm font-semibold tabular-nums">{fmtTime(match.kickoff)}</div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">
          {match.home} <span className="text-ink-4">vs</span> {match.away}
        </div>
        <div className="truncate text-xs text-ink-3">
          {match.competition} · {SPORT_LABEL[match.sport]}
        </div>
      </div>
      <div className="shrink-0">
        {match.status === "live" ? (
          <Badge className="border-transparent bg-[var(--theme-c)]/15 text-[var(--theme-c)]">
            <span className="live-dot mr-1" aria-hidden /> {match.minute}&prime;
          </Badge>
        ) : match.status === "finished" ? (
          <Badge variant="outline" className="text-ink-4">
            FT {match.scoreHome}-{match.scoreAway}
          </Badge>
        ) : (
          <Badge variant="outline" className="text-ink-2">{countdown(match.kickoff, now)}</Badge>
        )}
      </div>
    </div>
  );
}

// ---------- notify section ----------

function NotifySection() {
  const push = usePush();
  const [showHint, setShowHint] = useState(false);
  return (
    <section id="notifications" className="scroll-mt-20">
      <div className="glass relative overflow-hidden rounded-3xl p-6 sm:p-8">
        <div className="pointer-events-none absolute inset-0 hero-glow opacity-60" aria-hidden />
        <div className="relative">
          <div className="flex items-center gap-2 text-sm font-medium text-[var(--theme-c)]">
            <BellRing className="h-4 w-4" aria-hidden />
            Auto match alerts
          </div>
          <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Never miss a moment of the match</h2>
          <ul className="mt-4 space-y-2 text-sm text-ink-2">
            <li className="flex items-start gap-2">
              <Zap className="mt-0.5 h-4 w-4 shrink-0 text-[var(--live-c)]" aria-hidden />
              Heads-up alert 30 minutes before every kickoff
            </li>
            <li className="flex items-start gap-2">
              <Radio className="mt-0.5 h-4 w-4 shrink-0 text-[var(--live-c)]" aria-hidden />
              Instant alert the moment a match goes live
            </li>
            <li className="flex items-start gap-2">
              <Tv className="mt-0.5 h-4 w-4 shrink-0 text-[var(--live-c)]" aria-hidden />
              Free and instant — no account needed, just this browser
            </li>
          </ul>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            {push.state === "checking" && (
              <Button disabled variant="secondary">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Checking device…
              </Button>
            )}
            {push.state === "unsupported" && (
              <div className="flex items-start gap-2 rounded-xl border border-[#e8c83c]/30 bg-[#e8c83c]/10 p-3 text-sm text-ink-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#e8c83c]" aria-hidden />
                <span>
                  This browser does not support push notifications. On iPhone/iPad, add MAGXTV to your Home Screen
                  (Share → Add to Home Screen), then open the app and enable alerts there.
                </span>
              </div>
            )}
            {(push.state === "unsubscribed" || push.state === "denied" || push.state === "error") && (
              <Button onClick={() => void push.enable()} disabled={push.busy} size="lg" className="font-semibold">
                {push.busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <BellRing className="h-4 w-4" aria-hidden />}
                Enable notifications
              </Button>
            )}
            {push.state === "subscribed" && (
              <>
                <Button onClick={() => void push.sendTest()} disabled={push.busy} size="lg" className="font-semibold">
                  {push.busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Zap className="h-4 w-4" aria-hidden />}
                  Send test alert
                </Button>
                <Button onClick={() => void push.disable()} disabled={push.busy} variant="outline">
                  {push.busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <BellOff className="h-4 w-4" aria-hidden />}
                  Turn off
                </Button>
              </>
            )}
          </div>

          {push.state === "denied" && (
            <p className="mt-3 text-sm text-[#ff8fa3]">
              Notifications are currently blocked in your browser settings. Unblock them for this site, then press enable.
            </p>
          )}
          {push.message && push.state !== "denied" && (
            <p className="mt-3 text-sm text-ink-2">{push.message}</p>
          )}
          {showHint && null}
          <button
            type="button"
            onClick={() => setShowHint(!showHint)}
            className="mt-4 text-xs text-ink-4 underline-offset-2 hover:underline"
          >
            {showHint ? "Hide device notes" : "Device notes & privacy"}
          </button>
          {showHint && (
            <p className="mt-2 max-w-xl text-xs leading-relaxed text-ink-3">
              Alerts are delivered by your browser&apos;s push service (Google/Mozilla/Apple) directly to this device.
              MAGXTV stores only an anonymous push token and your browser user-agent — no name, email or account.
              Works out of the box on Android, Windows and macOS browsers; on iPhone/iPad use Add to Home Screen first.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

// ---------- main app ----------

export function MagxtvApp() {
  const { state, error } = useMatches();
  const [sport, setSport] = useState<SportId | "all">("all");
  const [view, setView] = useState<"matches" | "channels">("matches");

  const switchView = (v: "matches" | "channels") => {
    setView(v);
    window.scrollTo({ top: 0 });
  };

  const now = state?.now ?? Date.now();
  const live = useMemo(() => (state?.matches ?? []).filter((m) => m.status === "live"), [state]);
  const upcoming = useMemo(
    () => (state?.matches ?? []).filter((m) => m.status === "upcoming" && m.kickoff - now < 48 * 3600_000),
    [state, now],
  );
  const filtered = useMemo(
    () => (sport === "all" ? upcoming : upcoming.filter((m) => m.sport === sport)),
    [upcoming, sport],
  );
  const groups = useMemo(() => {
    const map = new Map<string, Match[]>();
    for (const m of filtered) {
      const key = dayLabel(m.kickoff, now);
      const arr = map.get(key) ?? [];
      arr.push(m);
      map.set(key, arr);
    }
    return Array.from(map.entries());
  }, [filtered, now]);

  const startingSoon = upcoming.filter((m) => m.kickoff - now < 2 * 3600_000).length;

  return (
    <div className="flex min-h-screen flex-col">
      {/* header */}
      <header className="sticky top-0 z-40 border-b border-white/5 bg-[var(--canvas)]/80 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-4">
          <a href="/" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--theme-c)]/15 text-[var(--theme-c)]">
              <Zap className="h-4 w-4" aria-hidden />
            </span>
            <span className="text-lg font-extrabold tracking-tight">
              MAGXTV<span className="text-[var(--theme-c)]">.CLICK</span>
            </span>
          </a>
          <nav aria-label="Main" className="hidden items-center gap-5 text-sm sm:flex">
            <button
              type="button"
              onClick={() => switchView("matches")}
              className={view === "matches" ? "font-semibold text-foreground" : "text-ink-2 hover:text-foreground"}
            >
              Matches
            </button>
            <button
              type="button"
              onClick={() => switchView("channels")}
              className={view === "channels" ? "font-semibold text-foreground" : "text-ink-2 hover:text-foreground"}
            >
              TV Channels
            </button>
            {view === "matches" && (
              <>
                <a href="#live" className="text-ink-2 hover:text-foreground">Live</a>
                <a href="#schedule" className="text-ink-2 hover:text-foreground">Schedule</a>
                <a href="#notifications" className="text-ink-2 hover:text-foreground">Notifications</a>
              </>
            )}
          </nav>
          {view === "matches" ? (
            <a
              href="#notifications"
              className="flex h-9 items-center gap-2 rounded-lg border border-[var(--theme-c)]/40 bg-[var(--theme-c)]/10 px-3 text-sm font-medium text-[var(--theme-c)] transition-colors hover:bg-[var(--theme-c)]/20 sm:hidden"
            >
              <BellRing className="h-4 w-4" aria-hidden />
              Alerts
            </a>
          ) : (
            <span className="flex h-9 items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 text-sm text-ink-3 sm:hidden">
              <Tv className="h-4 w-4" aria-hidden />
              Channels
            </span>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-16">
        {view === "matches" && (
        <>
        {/* hero */}
        <section className="hero-glow -mx-4 px-4 pb-10 pt-14 sm:pt-20">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-[var(--theme-c)]">
            Live sports broadcast &amp; match coverage
          </p>
          <h1 className="mt-3 max-w-2xl text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-5xl">
            Every match. Live.
            <br />
            <span className="text-[var(--theme-c)]">Never miss kickoff.</span>
          </h1>
          <p className="mt-4 max-w-xl text-base text-ink-2 sm:text-lg">
            Live scores, the full schedule and automatic alerts on your devices — 30 minutes before kickoff and
            the second a match goes live.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <a
              href="#notifications"
              className="flex h-11 items-center gap-2 rounded-xl bg-[var(--theme-c)] px-5 font-semibold text-[#062d18] shadow-[0_0_28px_var(--theme-glow)] transition-transform hover:scale-[1.02]"
            >
              <BellRing className="h-4 w-4" aria-hidden />
              Enable notifications
            </a>
            <a
              href="#schedule"
              className="flex h-11 items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-5 font-medium text-ink-2 transition-colors hover:bg-white/10"
            >
              <CalendarDays className="h-4 w-4" aria-hidden />
              Browse schedule
            </a>
            <button
              type="button"
              onClick={() => switchView("channels")}
              className="flex h-11 items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-5 font-medium text-ink-2 transition-colors hover:bg-white/10"
            >
              <PlayCircle className="h-4 w-4" aria-hidden />
              Watch TV channels
            </button>
          </div>
          <div className="mt-7 flex flex-wrap gap-2 text-xs">
            <Badge variant="outline" className="border-[var(--theme-c)]/30 bg-[var(--theme-c)]/10 text-[var(--theme-c)]">
              <span className="live-dot mr-1.5" aria-hidden />
              {state ? `${live.length} live now` : "loading…"}
            </Badge>
            <Badge variant="outline" className="text-ink-2">{state ? `${startingSoon} starting soon` : "…"}</Badge>
            <Badge variant="outline" className="text-ink-2">8 sports</Badge>
            <Badge variant="outline" className="text-ink-2">Alerts on Android · iOS · Desktop</Badge>
          </div>
        </section>

        {/* live */}
        <section id="live" className="scroll-mt-20">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-xl font-bold tracking-tight sm:text-2xl">Live now</h2>
            {state && <span className="text-sm text-ink-3">{live.length} in play</span>}
          </div>
          {error && !state && (
            <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-ink-2">
              Could not load matches ({error}). Retrying automatically…
            </div>
          )}
          {!error && !state && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-36 animate-pulse rounded-2xl bg-white/5" aria-hidden />
              ))}
            </div>
          )}
          {state && live.length === 0 && (
            <p className="rounded-xl border border-white/5 bg-white/[0.02] p-6 text-sm text-ink-3">
              No matches in play right now — the next ones are below. Enable alerts and you&apos;ll know the second they kick off.
            </p>
          )}
          {state && live.length > 0 && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {live.slice(0, 9).map((m) => (
                <LiveCard key={m.id} match={m} driftMin={Math.floor((Date.now() - now) / 60_000)} />
              ))}
            </div>
          )}
        </section>

        {/* schedule */}
        <section id="schedule" className="mt-12 scroll-mt-20">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-xl font-bold tracking-tight sm:text-2xl">Upcoming schedule</h2>
            <span className="text-sm text-ink-3">{state ? `${filtered.length} fixtures` : ""}</span>
          </div>
          <div className="scroll-slim mb-5 flex gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSport("all")}
              className={`whitespace-nowrap rounded-full border px-4 py-1.5 text-sm transition-colors ${
                sport === "all"
                  ? "border-[var(--theme-c)] bg-[var(--theme-c)]/15 text-[var(--theme-c)]"
                  : "border-white/10 text-ink-2 hover:bg-white/5"
              }`}
            >
              All sports
            </button>
            {SPORT_IDS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSport(s)}
                className={`whitespace-nowrap rounded-full border px-4 py-1.5 text-sm transition-colors ${
                  sport === s
                    ? "border-[var(--theme-c)] bg-[var(--theme-c)]/15 text-[var(--theme-c)]"
                    : "border-white/10 text-ink-2 hover:bg-white/5"
                }`}
              >
                {SPORT_LABEL[s]}
              </button>
            ))}
          </div>

          {state && filtered.length === 0 && (
            <p className="rounded-xl border border-white/5 bg-white/[0.02] p-6 text-sm text-ink-3">
              No upcoming fixtures for this sport in the next 48 hours. Try another sport.
            </p>
          )}
          <div className="space-y-6">
            {groups.map(([label, matches]) => (
              <div key={label}>
                <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-ink-3">{label}</h3>
                <div className="space-y-2">
                  {matches.map((m) => (
                    <ScheduleRow key={m.id} match={m} now={now} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* notifications */}
        <div className="mt-12">
          <NotifySection />
        </div>
        </>
        )}

        {view === "channels" && <ChannelsView />}
      </main>

      {/* sticky footer */}
      <footer className="mt-auto border-t border-white/5 bg-[var(--surface-1)]/60">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-2 px-4 py-5 text-sm text-ink-3 sm:flex-row">
          <span>© {new Date().getFullYear()} MAGXTV.CLICK — real matches, live action every moment.</span>
          <nav aria-label="Footer" className="flex items-center gap-4">
            <button type="button" onClick={() => switchView("matches")} className="hover:text-foreground">Matches</button>
            <button type="button" onClick={() => switchView("channels")} className="hover:text-foreground">TV Channels</button>
            {view === "matches" && <a href="#notifications" className="hover:text-foreground">Notifications</a>}
          </nav>
        </div>
      </footer>
    </div>
  );
}
