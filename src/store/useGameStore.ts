"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { isYesterday } from "@/lib/daily/calendar";
import { dailyDelta, divisionFor, gauntletDelta, STARTING_MMR, type Faction } from "@/lib/game/ranked";
import { feetFor, TOWER_FT, type RoundResult } from "@/lib/game/resolver";

export type RunMode = "daily" | "archive" | "pack" | "gauntlet";

export interface DailyRecord {
  score: number;
  feet: number;
  tiers: number[];
  delta: number | null;
  ranked: boolean;
  catchName: string | null;
}

export interface LpEntry {
  date: string;
  delta: number;
  mode: RunMode;
}

export interface Career {
  runs: number;
  totalPts: number;
  bestScore: number;
  berkrillions: number;
  gauntletWins: number;
  gauntletLosses: number;
  bearTrapGames: number;
}

export interface RunInput {
  mode: RunMode;
  /** Pacific date the run belongs to (daily/archive) or was played on. */
  dateKey: string;
  todayKey: string;
  results: RoundResult[];
  ghostMmr?: number;
}

export interface RunSummary {
  mode: RunMode;
  dateKey: string;
  score: number;
  feet: number;
  ranked: boolean;
  mmrBefore: number;
  mmrAfter: number;
  delta: number;
  promoted: boolean;
  demoted: boolean;
  newBadges: string[];
  ghostScore: number | null;
  outcome: "win" | "loss" | "draw" | null;
}

interface Persisted {
  mmr: number;
  peakMmr: number;
  streak: number;
  bestStreak: number;
  lastDailyDate: string | null;
  history: Record<string, DailyRecord>;
  lpLog: LpEntry[];
  badges: string[];
  career: Career;
  muted: boolean;
  theme: "day" | "night";
  faction: Faction;
  /** Name shown on the leaderboard. Empty until the player types one. */
  playerName: string;
  colorblind: boolean;
  /** Whether a near-miss guess gets a "Did you mean X?" suggestion, or is just scored wrong. */
  suggestCorrections: boolean;
  /** Whether shared results include the game link. */
  shareLink: boolean;
}

interface Actions {
  toggleMute: () => void;
  toggleTheme: () => void;
  setTheme: (theme: "day" | "night") => void;
  setFaction: (f: Faction) => void;
  setPlayerName: (name: string) => void;
  toggleColorblind: () => void;
  toggleSuggestCorrections: () => void;
  toggleShareLink: () => void;
  recordRun: (input: RunInput) => RunSummary;
  recordBearTrap: () => string[];
}

export type GameState = Persisted & Actions;

const DEFAULTS: Persisted = {
  mmr: STARTING_MMR,
  peakMmr: STARTING_MMR,
  streak: 0,
  bestStreak: 0,
  lastDailyDate: null,
  history: {},
  lpLog: [],
  badges: [],
  career: { runs: 0, totalPts: 0, bestScore: 0, berkrillions: 0, gauntletWins: 0, gauntletLosses: 0, bearTrapGames: 0 },
  muted: false,
  theme: "day",
  faction: "Southside",
  playerName: "",
  colorblind: false,
  suggestCorrections: true,
  shareLink: true,
};

/**
 * The streak to show today. The saved streak only updates when a daily climb is finished, so after a
 * missed day it would still show the old number; if the last daily climb was before yesterday, it's broken.
 */
export function liveStreak(streak: number, lastDailyDate: string | null, todayKey: string): number {
  if (!lastDailyDate || !todayKey) return streak;
  return lastDailyDate === todayKey || isYesterday(lastDailyDate, todayKey) ? streak : 0;
}

export const STORAGE_KEY = "berkrillion-storage-v1";
export const PLAYER_NAME_MAX = 20;
const STORE_VERSION = 1;

/** Sunset mode was removed: a save from before then that still says "sunset" opens at night. */
const noSunset = (old: Partial<Persisted>): Partial<Persisted> => ((old.theme as string) === "sunset" ? { theme: "night" } : {});

export const useGameStore = create<GameState>()(
  persist(
    (set, get) => ({
      ...DEFAULTS,
      toggleMute: () => set((s) => ({ muted: !s.muted })),
      toggleTheme: () => set((s) => ({ theme: s.theme === "day" ? "night" : "day" })),
      setTheme: (theme) => set({ theme }),
      setFaction: (faction) => set({ faction }),
      setPlayerName: (name) => set({ playerName: name.slice(0, PLAYER_NAME_MAX) }),
      toggleColorblind: () => set((s) => ({ colorblind: !s.colorblind })),
      toggleSuggestCorrections: () => set((s) => ({ suggestCorrections: !s.suggestCorrections })),
      toggleShareLink: () => set((s) => ({ shareLink: !s.shareLink })),

      recordRun: (input) => {
        const s = get();
        const score = input.results.reduce((acc, r) => acc + r.total, 0);
        const feet = feetFor(score);
        const isToday = input.dateKey === input.todayKey;
        const firstDaily = input.mode === "daily" && isToday && !s.history[input.dateKey];
        const ghostScore =
          input.mode === "gauntlet" ? input.results.reduce((acc, r) => acc + (r.ghost?.total ?? 0), 0) : null;
        const outcome =
          ghostScore === null ? null : score > ghostScore ? "win" : score < ghostScore ? "loss" : "draw";

        let delta = 0;
        let ranked = false;
        if (firstDaily) {
          ranked = true;
          delta = dailyDelta(score, s.mmr);
        } else if (input.mode === "gauntlet" && outcome) {
          ranked = true;
          delta = gauntletDelta(s.mmr, input.ghostMmr ?? s.mmr, outcome === "win" ? 1 : outcome === "loss" ? 0 : 0.5);
        }
        const mmrAfter = Math.max(0, s.mmr + delta);
        const before = divisionFor(s.mmr).id;
        const after = divisionFor(mmrAfter).id;

        let streak = s.streak;
        let lastDailyDate = s.lastDailyDate;
        if (firstDaily) {
          streak = s.lastDailyDate && isYesterday(s.lastDailyDate, input.dateKey) ? s.streak + 1 : 1;
          lastDailyDate = input.dateKey;
        }

        const best = [...input.results].sort((a, b) => b.tier - a.tier || b.total - a.total)[0];
        const history = { ...s.history };
        if ((input.mode === "daily" || input.mode === "archive") && !history[input.dateKey]) {
          history[input.dateKey] = {
            score,
            feet,
            tiers: input.results.map((r) => r.tier),
            delta: ranked ? delta : null,
            ranked,
            catchName: best && best.tier > 0 ? best.entityName : null,
          };
        }

        const earned = new Set<string>();
        if (input.mode === "daily" || input.mode === "archive") earned.add("first-ascent");
        if (input.results.some((r) => r.tier === 100)) earned.add("carillon");
        if (feet >= TOWER_FT) earned.add("above-fog");
        if (input.results.length >= 5 && input.results.every((r) => r.tier > 0)) earned.add("clean-sheet");
        if (streak >= 7) earned.add("berkeley-time");
        if (after > before) earned.add("promoted");
        if (outcome === "win") earned.add("ghostbuster");
        const newBadges = [...earned].filter((b) => !s.badges.includes(b));

        set({
          mmr: mmrAfter,
          peakMmr: Math.max(s.peakMmr, mmrAfter),
          streak,
          bestStreak: Math.max(s.bestStreak, streak),
          lastDailyDate,
          history,
          lpLog: ranked ? [...s.lpLog, { date: input.todayKey, delta, mode: input.mode }].slice(-400) : s.lpLog,
          badges: [...s.badges, ...newBadges],
          career: {
            ...s.career,
            runs: s.career.runs + 1,
            totalPts: s.career.totalPts + score,
            bestScore: Math.max(s.career.bestScore, score),
            berkrillions: s.career.berkrillions + input.results.filter((r) => r.tier === 100).length,
            gauntletWins: s.career.gauntletWins + (outcome === "win" ? 1 : 0),
            gauntletLosses: s.career.gauntletLosses + (outcome === "loss" ? 1 : 0),
          },
        });

        return {
          mode: input.mode,
          dateKey: input.dateKey,
          score,
          feet,
          ranked,
          mmrBefore: s.mmr,
          mmrAfter,
          delta,
          promoted: after > before,
          demoted: after < before,
          newBadges,
          ghostScore,
          outcome,
        };
      },

      recordBearTrap: () => {
        const s = get();
        const newBadges = s.badges.includes("last-bear") ? [] : ["last-bear"];
        set({
          badges: [...s.badges, ...newBadges],
          career: { ...s.career, bearTrapGames: s.career.bearTrapGames + 1 },
        });
        return newBadges;
      },
    }),
    {
      name: STORAGE_KEY,
      version: STORE_VERSION,
      storage: createJSONStorage(() => localStorage),
      partialize: (s): Persisted => ({
        mmr: s.mmr,
        peakMmr: s.peakMmr,
        streak: s.streak,
        bestStreak: s.bestStreak,
        lastDailyDate: s.lastDailyDate,
        history: s.history,
        lpLog: s.lpLog,
        badges: s.badges,
        career: s.career,
        muted: s.muted,
        theme: s.theme,
        faction: s.faction,
        playerName: s.playerName,
        colorblind: s.colorblind,
        suggestCorrections: s.suggestCorrections,
        shareLink: s.shareLink,
      }),
      // Any older or partial save is layered over current defaults so new fields always exist.
      migrate: (persisted): Persisted => {
        const old = (persisted ?? {}) as Partial<Persisted>;
        return { ...DEFAULTS, ...old, ...noSunset(old), career: { ...DEFAULTS.career, ...(old.career ?? {}) } };
      },
      merge: (persisted, current) => {
        const old = (persisted ?? {}) as Partial<Persisted>;
        return { ...current, ...old, ...noSunset(old), career: { ...DEFAULTS.career, ...(old.career ?? {}) } };
      },
    },
  ),
);
