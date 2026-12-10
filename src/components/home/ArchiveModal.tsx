"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { addDays, dayNumber, LAUNCH_DATE, weekdayOf } from "@/lib/daily/calendar";
import { useGameStore } from "@/store/useGameStore";
import { fmt, Modal } from "@/components/ui";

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
}: {
  open: boolean;
  onClose: () => void;
  todayKey: string;
  onPlayDate: (dateKey: string) => void;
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
    <Modal open={open} onClose={onClose} title="Past Climbs" compact>
      <div>
        <div>
          <div className="mb-2 flex items-center justify-between">
            <button className="btn btn-icon" disabled={!canPrev} onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month">
              <ChevronLeft size={18} />
            </button>
            <p className="font-mono text-xs font-bold uppercase tracking-widest">{label}</p>
            <button className="btn btn-icon" disabled={!canNext} onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month">
              <ChevronRight size={18} />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-0.5 text-center">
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
                      {fmt(rec.score)}
                    </span>
                  ) : (
                    playable && <span className="mt-0.5 font-mono text-[9px] font-medium opacity-60">#{dayNumber(key)}</span>
                  )}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[11px] font-medium leading-snug text-muted">Pick a day to replay (unranked).</p>
        </div>
      </div>
    </Modal>
  );
}
