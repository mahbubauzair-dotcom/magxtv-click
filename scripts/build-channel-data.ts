/**
 * Curates the MAGXTV channel catalog from the iptv-org open source project
 * (https://github.com/iptv-org/iptv) and writes public/data/channels.json,
 * which the TV Channels UI fetches at runtime.
 *
 * Sources fetched at run time:
 *   - https://iptv-org.github.io/api/channels.json  (channel metadata)
 *   - https://iptv-org.github.io/api/streams.json  (stream records: quality/labels/headers)
 *   - https://iptv-org.github.io/api/countries.json (ISO code -> name)
 *   - https://iptv-org.github.io/iptv/categories/<slug>.m3u (playlist entries: id/logo/url)
 *
 * Curation rules:
 *   - sports channels are kept in full; other categories are capped
 *   - NSFW channels are dropped
 *   - streams that require a custom User-Agent are dropped (browsers cannot set it)
 *   - one best stream per channel (quality > 24/7 > no-referrer)
 *   - featured = curated list of well-known sports channels (shown as "Popular")
 *
 * Re-run any time to refresh the snapshot:  bun scripts/build-channel-data.ts
 */

const API = "https://iptv-org.github.io/api";
const PL = "https://iptv-org.github.io/iptv/categories";

const INCLUDED_CATS = ["sports", "news", "entertainment", "movies", "kids", "music", "documentary"] as const;

const CAPS: Record<string, number> = {
  sports: 2000,
  news: 260,
  entertainment: 260,
  movies: 160,
  kids: 120,
  music: 120,
  documentary: 110,
};

const QUALITY_RANK: Record<string, number> = {
  "2160p": 6,
  "1080p": 5,
  "720p": 4,
  "576p": 3,
  "480p": 3,
  "406p": 2,
  "360p": 2,
};

/** Name patterns (lowercase, matched against sports channels) for the "Popular" row. */
const FEATURED_PATTERNS = [
  "bein", "sky sports", "espn", "eurosport", "willow", "ptv sports", "ten sports",
  "star sports", "sony sports", "geo super", "supersport", "fox sports", "nba tv",
  "nfl network", "tennis channel", "fight sports", "astro supersport", "a sports",
  "dd sports", "premier sports", "dazn", "sports18", "sports 18", "criclife",
  "tsn", "sportv", "globo esporte", "arena sport", "nova sport", "fifa", "uefa",
];

interface RawChannel {
  id: string; name: string; country: string | null;
  categories: string[]; is_nsfw: boolean; website: string | null;
}
interface RawStream {
  channel: string | null; feed: string | null; title: string | null; url: string;
  quality: string | null; labels: string[] | null; user_agent: string | null; referrer: string | null;
}
interface RawCountry { code: string; name: string }

interface M3uEntry {
  tvgId: string | null; logo: string | null; name: string;
  url: string; userAgent: string | null; referrer: string | null;
}

function parseAttrs(line: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([A-Za-z0-9_-]+)="([^"]*)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) out[m[1]] = m[2];
  return out;
}

function parseM3U(text: string): M3uEntry[] {
  const entries: M3uEntry[] = [];
  let cur: M3uEntry | null = null;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#EXTINF")) {
      const attrs = parseAttrs(line);
      const comma = line.lastIndexOf(",");
      const name = comma >= 0 ? line.slice(comma + 1).trim() : "Unknown";
      cur = { tvgId: attrs["tvg-id"] || null, logo: attrs["tvg-logo"] || null, name, url: "", userAgent: null, referrer: null };
    } else if (line.startsWith("#EXTVLCOPT:http-user-agent=")) {
      if (cur) cur.userAgent = line.slice("#EXTVLCOPT:http-user-agent=".length);
    } else if (line.startsWith("#EXTVLCOPT:http-referrer=")) {
      if (cur) cur.referrer = line.slice("#EXTVLCOPT:http-referrer=".length);
    } else if (!line.startsWith("#")) {
      if (cur && /^https?:\/\//i.test(line)) {
        cur.url = line;
        entries.push(cur);
        cur = null;
      }
    }
  }
  return entries;
}

function stripQualitySuffix(name: string): { name: string; quality: string | null } {
  let n = name;
  let quality: string | null = null;
  for (let i = 0; i < 4; i++) {
    const before = n;
    // trailing bracket labels like [Not 24/7], [Geo-blocked]
    n = n.replace(/\s*\[[^\]]*\]\s*$/i, "");
    const m = n.match(/\s*\((\d{3,4})p\)\s*$/i);
    if (m) {
      quality = `${m[1]}p`;
      n = n.slice(0, m.index).trim();
    }
    if (n === before) break;
  }
  return { name: n.trim(), quality };
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return (await res.json()) as T;
}
async function fetchText(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return await res.text();
}

async function main() {
  console.log("Fetching iptv-org datasets ...");
  const [channels, streams, countries] = await Promise.all([
    fetchJson<RawChannel[]>(`${API}/channels.json`),
    fetchJson<RawStream[]>(`${API}/streams.json`),
    fetchJson<RawCountry[]>(`${API}/countries.json`),
  ]);

  const channelById = new Map(channels.map((c) => [c.id, c]));
  const streamByUrl = new Map(streams.map((s) => [s.url, s]));
  const countryNames: Record<string, string> = {};
  for (const c of countries) countryNames[c.code] = c.name;

  console.log(`channels=${channels.length} streams=${streams.length}; parsing playlists ...`);
  const m3uTexts = await Promise.all(INCLUDED_CATS.map((c) => fetchText(`${PL}/${c}.m3u`)));

  /** channel id -> best candidate */
  const best = new Map<string, {
    id: string; name: string; logo: string | null; cats: string[]; country: string | null;
    url: string; quality: string | null; labels: string[]; referrer: boolean; featured: boolean;
    rank: number;
  }>();

  let droppedNsfw = 0, droppedNoMeta = 0, droppedUserAgent = 0;

  INCLUDED_CATS.forEach((cat, catIdx) => {
    for (const e of parseM3U(m3uTexts[catIdx])) {
      if (!e.tvgId) { droppedNoMeta++; continue; }
      const baseId = e.tvgId.split("@")[0];
      const ch = channelById.get(baseId);
      if (!ch || !ch.name) { droppedNoMeta++; continue; }
      if (ch.is_nsfw) { droppedNsfw++; continue; }
      if (e.userAgent) { droppedUserAgent++; continue; }
      const stream = streamByUrl.get(e.url);
      const q = stripQualitySuffix(e.name);
      const quality = stream?.quality ?? q.quality ?? null;
      const labels = stream?.labels ?? [];
      const cats = ch.categories.filter((c) => (INCLUDED_CATS as readonly string[]).includes(c));
      const displayCats = cats.length ? cats : [cat];
      const rank =
        (QUALITY_RANK[quality] ?? 0) * 10 +
        (labels.includes("Not 24/7") ? -3 : 0) +
        (e.referrer ? -5 : 0);
      const prev = best.get(baseId);
      if (prev) {
        if (!prev.cats.some((c) => displayCats.includes(c))) prev.cats.push(...displayCats.filter((c) => !prev.cats.includes(c)));
        if (rank > prev.rank) {
          prev.url = e.url; prev.quality = quality; prev.labels = labels; prev.referrer = !!e.referrer;
          prev.rank = rank; if (e.logo) prev.logo = e.logo;
        }
        continue;
      }
      const lower = ch.name.toLowerCase();
      best.set(baseId, {
        id: baseId,
        name: q.name || ch.name,
        logo: e.logo ?? null,
        cats: [...displayCats],
        country: ch.country,
        url: e.url,
        quality,
        labels,
        referrer: !!e.referrer,
        featured: displayCats[0] === "sports" && FEATURED_PATTERNS.some((p) => lower.includes(p)),
        rank,
      });
    }
  });

  console.log(`dropped: nsfw=${droppedNsfw} noMeta=${droppedNoMeta} userAgentRequired=${droppedUserAgent}`);

  // group by primary category, sort, cap
  const all = [...best.values()];
  const kept: typeof all = [];
  const counts: Record<string, number> = {};
  for (const cat of INCLUDED_CATS) {
    const group = all
      .filter((c) => c.cats[0] === cat)
      .sort((a, b) =>
        Number(b.featured) - Number(a.featured) ||
        b.rank - a.rank ||
        a.name.localeCompare(b.name))
      .slice(0, CAPS[cat]);
    kept.push(...group);
    counts[cat] = group.length;
  }

  // global order: featured (popular) first, then alphabetical
  kept.sort((a, b) =>
    Number(b.featured) - Number(a.featured) ||
    a.cats[0].localeCompare(b.cats[0]) ||
    a.name.localeCompare(b.name));

  const out = {
    source: "iptv-org open channel catalog (github.com/iptv-org/iptv), curated snapshot",
    generatedAt: new Date().toISOString(),
    counts,
    countries: countryNames,
    channels: kept.map((c) => ({
      id: c.id,
      name: c.name,
      cats: c.cats,
      country: c.country,
      logo: c.logo,
      url: c.url,
      quality: c.quality,
      labels: c.labels.length ? c.labels : undefined,
      referrer: c.referrer || undefined,
      featured: c.featured || undefined,
    })),
  };

  const json = JSON.stringify(out);
  const dir = new URL("../public/data/", import.meta.url).pathname;
  await (await import("node:fs/promises")).mkdir(dir, { recursive: true });
  await (await import("node:fs/promises")).writeFile(`${dir}channels.json`, json, "utf8");

  console.log(`Wrote public/data/channels.json: ${kept.length} channels (${(json.length / 1024).toFixed(0)} KB)`);
  console.log(`counts: ${JSON.stringify(counts)}`);
  console.log(`featured: ${kept.filter((c) => c.featured).length}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
