"use client";

import { useEffect, useState } from "react";

/** promptId → name of whoever first found that prompt's 100-point answer that day. */
export type FirstFinds = Record<string, string>;

/**
 * Reads the day's first finds from /api/finds. Pass a changing `refresh` (e.g. after a run is saved) to re-read.
 * Returns null until loaded, or when the leaderboard database isn't available.
 */
export function useFirstFinds(date: string, refresh: unknown = null): FirstFinds | null {
  const [finds, setFinds] = useState<FirstFinds | null>(null);
  useEffect(() => {
    if (!date) return;
    let live = true;
    fetch(`/api/finds?date=${encodeURIComponent(date)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j: { available?: boolean; finds?: FirstFinds }) => live && setFinds(j.available ? (j.finds ?? {}) : null))
      .catch(() => live && setFinds(null));
    return () => {
      live = false;
    };
  }, [date, refresh]);
  return finds;
}
