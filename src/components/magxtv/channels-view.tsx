"use client";

// TV Channels view: searchable, category-filtered grid over the curated
// iptv-org catalog, with a "Popular" strip for featured sports channels
// and an in-page HLS player modal.

import { useMemo, useState } from "react";
import { Play, Search, Star, Tv } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  CHANNEL_CATS,
  CHANNEL_CAT_LABEL,
  ChannelEntry,
  useChannels,
} from "./use-channels";
import { ChannelLogo, ChannelPlayer } from "./channel-player";

const PAGE = 60;

function ChannelCard({ channel, onPlay }: { channel: ChannelEntry; onPlay: () => void }) {
  const not247 = channel.labels?.includes("Not 24/7");
  return (
    <button
      type="button"
      onClick={onPlay}
      className="glass group flex flex-col items-start gap-3 rounded-2xl p-4 text-left transition-colors hover:border-[var(--theme-c)]/40"
    >
      <div className="flex w-full items-center gap-3">
        <ChannelLogo channel={channel} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold leading-tight">{channel.name}</div>
          <div className="mt-0.5 truncate text-xs text-ink-3">
            {channel.cats.map((c) => CHANNEL_CAT_LABEL[c] ?? c).join(", ")}
            {channel.country ? ` · ${channel.country}` : ""}
          </div>
        </div>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--theme-c)]/10 text-[var(--theme-c)] transition-transform group-hover:scale-110">
          <Play className="ml-0.5 h-3.5 w-3.5" aria-hidden />
        </span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {channel.featured && (
          <Badge variant="outline" className="gap-1 border-transparent bg-[#f5c451]/15 text-[#f5c451]">
            <Star className="h-3 w-3" aria-hidden /> Popular
          </Badge>
        )}
        {channel.quality && (
          <Badge variant="outline" className="border-transparent bg-white/5 text-ink-2">
            {channel.quality}
          </Badge>
        )}
        {not247 && (
          <Badge variant="outline" className="border-transparent bg-white/5 text-ink-3">
            Not 24/7
          </Badge>
        )}
      </div>
    </button>
  );
}

export function ChannelsView() {
  const { data, error } = useChannels();
  const [cat, setCat] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [visible, setVisible] = useState(PAGE);
  const [playing, setPlaying] = useState<ChannelEntry | null>(null);

  const featured = useMemo(
    () => (data ? data.channels.filter((c) => c.featured).slice(0, 14) : []),
    [data],
  );

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    return data.channels.filter((c) => {
      if (cat !== "all" && !c.cats.includes(cat)) return false;
      if (q && !c.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data, cat, query]);

  const shown = filtered.slice(0, visible);

  return (
    <section className="pb-10 pt-10">
      <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.2em] text-[var(--theme-c)]">
        <Tv className="h-4 w-4" aria-hidden />
        Live TV from the open catalog
      </div>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">
        TV <span className="text-[var(--theme-c)]">Channels</span>
      </h1>
      <p className="mt-2 max-w-xl text-sm text-ink-2">
        Hundreds of free, publicly available channels — sports, news, movies and more — streamed
        directly in your browser. Tap any channel to watch.
      </p>

      {/* search + category filter */}
      <div className="mt-6 flex flex-col gap-3">
        <label className="relative block max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-4" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setVisible(PAGE);
            }}
            placeholder="Search channels — beIN, PTV Sports, CNN…"
            className="h-11 w-full rounded-xl border border-white/10 bg-white/[0.04] pl-9 pr-3 text-sm outline-none placeholder:text-ink-4 focus:border-[var(--theme-c)]/50"
            aria-label="Search channels"
          />
        </label>
        <div className="scroll-slim flex gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => {
              setCat("all");
              setVisible(PAGE);
            }}
            className={`whitespace-nowrap rounded-full border px-4 py-1.5 text-sm transition-colors ${
              cat === "all"
                ? "border-[var(--theme-c)] bg-[var(--theme-c)]/15 text-[var(--theme-c)]"
                : "border-white/10 text-ink-2 hover:bg-white/5"
            }`}
          >
            All{data ? ` (${data.channels.length})` : ""}
          </button>
          {CHANNEL_CATS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => {
                setCat(c);
                setVisible(PAGE);
              }}
              className={`whitespace-nowrap rounded-full border px-4 py-1.5 text-sm transition-colors ${
                cat === c
                  ? "border-[var(--theme-c)] bg-[var(--theme-c)]/15 text-[var(--theme-c)]"
                  : "border-white/10 text-ink-2 hover:bg-white/5"
              }`}
            >
              {CHANNEL_CAT_LABEL[c]}
              {data?.counts[c] ? ` (${data.counts[c]})` : ""}
            </button>
          ))}
        </div>
      </div>

      {/* featured strip */}
      {cat === "all" && !query && featured.length > 0 && (
        <div className="mt-8">
          <h2 className="mb-3 flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wider text-ink-3">
            <Star className="h-3.5 w-3.5 text-[#f5c451]" aria-hidden /> Popular sports channels
          </h2>
          <div className="scroll-slim flex gap-3 overflow-x-auto pb-2">
            {featured.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setPlaying(c)}
                className="glass flex w-44 shrink-0 items-center gap-2.5 rounded-xl p-3 text-left transition-colors hover:border-[var(--theme-c)]/40"
              >
                <ChannelLogo channel={c} />
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold">{c.name}</div>
                  <div className="text-[11px] text-ink-4">{c.country ?? ""}</div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* grid */}
      <div className="mt-8">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold tracking-tight sm:text-xl">
            {cat === "all" ? "All channels" : CHANNEL_CAT_LABEL[cat] ?? cat}
          </h2>
          <span className="text-sm text-ink-3">{filtered.length} channels</span>
        </div>

        {error && !data && (
          <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-ink-2">
            Could not load the channel list ({error}). Retrying automatically…
          </div>
        )}
        {!error && !data && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-28 animate-pulse rounded-2xl bg-white/5" aria-hidden />
            ))}
          </div>
        )}
        {data && filtered.length === 0 && (
          <p className="rounded-xl border border-white/5 bg-white/[0.02] p-6 text-sm text-ink-3">
            No channels match your search. Try a shorter name or another category.
          </p>
        )}
        {data && filtered.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((c) => (
              <ChannelCard key={c.id} channel={c} onPlay={() => setPlaying(c)} />
            ))}
          </div>
        )}
        {data && filtered.length > shown.length && (
          <div className="mt-6 text-center">
            <button
              type="button"
              onClick={() => setVisible((v) => v + PAGE)}
              className="rounded-xl border border-white/10 bg-white/5 px-5 py-2.5 text-sm font-medium text-ink-2 transition-colors hover:bg-white/10"
            >
              Show more ({filtered.length - shown.length} left)
            </button>
          </div>
        )}
      </div>

      <p className="mt-10 text-xs leading-relaxed text-ink-4">
        Channel streams are sourced from the iptv-org open catalog (github.com/iptv-org/iptv) and are
        publicly available broadcasts curated by its community. Availability and quality depend on each
        broadcaster. {data ? `Snapshot from ${data.generatedAt.slice(0, 10)}.` : ""}
      </p>

      {playing && <ChannelPlayer channel={playing} onClose={() => setPlaying(null)} />}
    </section>
  );
}
