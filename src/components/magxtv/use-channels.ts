"use client";

// Loads the curated iptv-org channel catalog (public/data/channels.json).
// The dataset is a static snapshot, so it is fetched once per session and cached.

import { useEffect, useState } from "react";

export interface ChannelEntry {
  id: string;
  name: string;
  cats: string[];
  country: string | null;
  logo: string | null;
  url: string;
  quality: string | null;
  labels?: string[];
  referrer?: boolean;
  featured?: boolean;
}

export interface ChannelsData {
  source: string;
  generatedAt: string;
  counts: Record<string, number>;
  countries: Record<string, string>;
  channels: ChannelEntry[];
}

export const CHANNEL_CATS = [
  "sports",
  "news",
  "entertainment",
  "movies",
  "kids",
  "music",
  "documentary",
] as const;

export const CHANNEL_CAT_LABEL: Record<string, string> = {
  sports: "Sports",
  news: "News",
  entertainment: "Entertainment",
  movies: "Movies",
  kids: "Kids",
  music: "Music",
  documentary: "Documentary",
};

let cache: ChannelsData | null = null;

export function useChannels() {
  const [data, setData] = useState<ChannelsData | null>(cache);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (cache) return;
    let alive = true;
    fetch("/data/channels.json")
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<ChannelsData>;
      })
      .then((d) => {
        cache = d;
        if (alive) {
          setData(d);
          setError(null);
        }
      })
      .catch((e) => {
        if (alive) setError(e instanceof Error ? e.message : "failed to load channels");
      });
    return () => {
      alive = false;
    };
  }, []);

  return { data, error };
}
