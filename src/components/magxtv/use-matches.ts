"use client";

// Polls /api/matches every 30s so scores and statuses stay fresh.

import { useCallback, useEffect, useState } from "react";
import type { Match } from "@/lib/matches/types";

export interface MatchesState {
  now: number;
  matches: Match[];
}

export function useMatches() {
  const [state, setState] = useState<MatchesState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/matches", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as MatchesState;
      setState(data);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "failed to load matches");
    }
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 30_000);
    return () => clearInterval(t);
  }, [load]);

  return { state, error, refresh: load };
}
