import "server-only";
import { cache } from "react";
import { dayNumber, prettyDate } from "@/lib/daily/calendar";
import type { Standing } from "./percentile";
import { boardFor, standingIn } from "./distribution";
import { dayScores, readRun, type SavedRun } from "./runs";
import { supabaseServer } from "./server";

/** Everything a share link shows. Cached per request, so the page, its metadata and its image read once. */
export interface ShareCard {
  run: SavedRun;
  day: number;
  dateLabel: string;
  ranked: boolean;
  standing: Standing | null;
  /** Set while simulated players fill out the board: how many real ones there are. */
  realPlayers?: number;
}

export const loadShareCard = cache(async (id: string): Promise<ShareCard | null> => {
  const db = supabaseServer();
  if (!db) return null;
  const run = await readRun(db, id);
  if (!run) return null;
  const ranked = run.mode === "daily";
  const board = boardFor(run.date, (await dayScores(db, run.date)) ?? []);
  return {
    run,
    day: dayNumber(run.date),
    dateLabel: prettyDate(run.date),
    ranked,
    // Worked out when the link is opened, so it stays current as more people play that day.
    standing: standingIn(board.scores, run.score, ranked),
    realPlayers: board.simulated ? board.real : undefined,
  };
});

/** The site's public address, for absolute links in previews. */
export function siteUrl(): URL {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL;
  if (explicit) return new URL(explicit);
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return new URL(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);
  if (process.env.VERCEL_URL) return new URL(`https://${process.env.VERCEL_URL}`);
  return new URL(`http://localhost:${process.env.PORT ?? 3000}`);
}
