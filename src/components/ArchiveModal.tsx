"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import type { PackId } from "@/data/schema";
import { addDays, dayNumber, LAUNCH_DATE, weekdayOf } from "@/lib/dailySeed";
import { tierInfo } from "@/lib/resolver";
import { useGameStore } from "@/store/useGameStore";
import { fmt, Modal } from "./ui";

export const PACKS: { id: PackId; name: string; blurb: string; emoji: string }[] = [
  { id: "eats", name: "Telegraph, Durant & Gourmet Ghetto Eats", blurb: "Counters, cafés, bakeries and the ghosts of closed favorites.", emoji: "🌭" },
  { id: "lore", name: "Cal Lore, Buildings & Weird Traditions", blurb: "Halls, libraries, superstitions, courses and famous Bears.", emoji: "🔔" },
  { id: "hills", name: "Berkeley Hills Stairs, Parks & Creeks", blurb: "Paths, rocks, Tilden, streets, neighborhoods and bus lines.", emoji: "🌲" },
  { id: "gilman", name: "924 Gilman, Counterculture & East Bay History", blurb: "Bands, bookstores, venues, co-ops and protest history.", emoji: "🎸" },
];

const monthOf = (key: string) => key.slice(0, 7);

function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

export default function ArchiveModal({
  open,
  onClose,
  todayKey,
  onPlayDate,
  onPlayPack,
}: {
  open: boolean;
  onClose: () => void;
  todayKey: string;
  onPlayDate: (dateKey: string) => void;
  onPlayPack: (pack: PackId) => void;
}) {
  const history = useGameStore((s) => s.history);
  const [month, setMonth] = useState(monthOf(todayKey));

  const first = `${month}-01`;
  const daysInMonth = Number(addDays(`${shiftMonth(month, 1)}-01`, -1).slice(8));
  const lead = weekdayOf(first);
  const label = new Date(`${first}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  const canPrev = month > monthOf(LAUNCH_DATE);
  const canNext = month < monthOf(todayKey);

  return (
    <Modal open={open} onClose={onClose} title="Archive & Practice Packs" wide>
      <div className="grid gap-5 md:grid-cols-2">
        <div>
          <div className="mb-2 flex items-center justify-between">
            <button className="btn btn-icon" disabled={!canPrev} onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month">
              <ChevronLeft size={18} />
            </button>
            <p className="font-display text-lg font-black">{label}</p>
            <button className="btn btn-icon" disabled={!canNext} onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month">
              <ChevronRight size={18} />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center">
            {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
              <span key={i} className="text-[10px] font-extrabold text-muted">
                {d}
              </span>
            ))}
            {Array.from({ length: lead }, (_, i) => (
              <span key={`b${i}`} />
            ))}
            {Array.from({ length: daysInMonth }, (_, i) => {
              const key = `${month}-${String(i + 1).padStart(2, "0")}`;
              const playable = key >= LAUNCH_DATE && key <= todayKey;
              const rec = history[key];
              const isToday = key === todayKey;
              const top = rec ? Math.max(...rec.tiers) : 0;
              return (
                <button
                  key={key}
                  disabled={!playable}
                  onClick={() => onPlayDate(key)}
                  className={`focusable flex aspect-square flex-col items-center justify-center rounded-md border-2 text-xs font-bold leading-none transition-colors ${
                    !playable
                      ? "cursor-not-allowed border-transparent text-muted/40"
                      : rec
                        ? "border-ink bg-gold/30 hover:bg-gold/50"
                        : isToday
                          ? "border-ink bg-blue text-white"
                          : "border-line hover:border-ink"
                  }`}
                  aria-label={
                    playable
                      ? `${key}, puzzle ${dayNumber(key)}${rec ? `, played, ${rec.score} points` : ""}${isToday ? ", today" : ""}`
                      : `${key}, not available`
                  }
                >
                  <span>{i + 1}</span>
                  {rec ? (
                    <span className="mt-0.5 font-mono text-[9px] font-semibold">
                      {tierInfo(top).emoji}
                      {fmt(rec.score)}
                    </span>
                  ) : (
                    playable && <span className="mt-0.5 font-mono text-[9px] font-medium opacity-60">#{dayNumber(key)}</span>
                  )}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs font-medium text-muted">
            Every date has one fixed set of seven prompts. Only your first run of today&apos;s set is ranked; archive
            runs and replays are unranked.
          </p>
        </div>

        <div>
          <p className="mb-2 font-display text-lg font-black">Themed Practice Packs</p>
          <ul className="grid gap-2">
            {PACKS.map((p) => (
              <li key={p.id}>
                <button className="btn h-auto w-full justify-start gap-3 py-2.5 text-left" onClick={() => onPlayPack(p.id)}>
                  <span className="text-2xl" aria-hidden>
                    {p.emoji}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-extrabold leading-tight">{p.name}</span>
                    <span className="block text-xs font-medium text-muted">{p.blurb}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs font-medium text-muted">Seven random prompts from the pack. Unranked, unlimited.</p>
        </div>
      </div>
    </Modal>
  );
}
