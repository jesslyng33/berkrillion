"use client";

import { Maximize2 } from "lucide-react";
import { useEffect, useState } from "react";
import { fmt, Modal } from "@/components/ui";
import { pacificDateKey } from "@/lib/daily/calendar";
import { fetchBoard, type Board, type BoardRow } from "@/lib/leaderboard/client";
import type { DailyRecord } from "@/store/useGameStore";

/** Rows in the small side panel; the expanded view shows every row the server sends (the top 10). */
const PANEL_ROWS = 5;
const BOARD_REFRESH_MS = 60_000;

function cachedBoard(date: string): Board | null {
  try {
    const raw = sessionStorage.getItem(`berkrillion-board:${date}`);
    return raw ? (JSON.parse(raw) as Board) : null;
  } catch {
    return null;
  }
}

/** Today's board from /api/scores, refreshed every minute and after the player's own score changes. */
export function useBoard(today?: DailyRecord): Board | null {
  const date = pacificDateKey();
  const [board, setBoard] = useState<Board | null>(() => cachedBoard(date));

  useEffect(() => {
    let live = true;
    const load = () =>
      fetchBoard(date)
        .then((b) => {
          if (!live) return;
          setBoard(b);
          try {
            sessionStorage.setItem(`berkrillion-board:${date}`, JSON.stringify(b));
          } catch {
            /* private mode */
          }
        })
        .catch(() => live && setBoard({ available: false }));
    load();
    const id = window.setInterval(load, BOARD_REFRESH_MS);
    return () => {
      live = false;
      window.clearInterval(id);
    };
  }, [date, today?.score]);

  return board;
}

interface BoardProps {
  board: Board | null;
  dayNumber: number;
  today?: DailyRecord;
  name: string;
  launched: boolean;
}

const sameRow = (a: BoardRow, b: BoardRow) => a.rank === b.rank && a.name === b.name && a.score === b.score;

function titleFor(launched: boolean, dayNumber: number) {
  return launched ? `Leaderboard · #${dayNumber}` : "Leaderboard";
}

function footerFor(board: Board | null) {
  if (board === null) return " ";
  if (!board.available) return "Live rankings coming soon";
  return `${fmt(board.total ?? 0)} climber${board.total === 1 ? "" : "s"} today`;
}

/** The ranked rows, plus the player's own row under them if they're further down. */
function BoardRows({ board, today, name, rows, expanded }: BoardProps & { rows: number; expanded: boolean }) {
  const rowClass = expanded ? "px-2 py-1.5 text-[13px] sm:px-3 sm:py-2 sm:text-sm" : "px-2 py-1 text-xs";
  const nameClass = expanded ? "break-words" : "truncate";

  if (board === null) return <li className={`${rowClass} text-ink/45`}>Loading…</li>;
  if (!board.available) {
    return (
      <li className={`flex items-center justify-between gap-3 rounded bg-gold/25 text-ink/80 ${rowClass}`}>
        <span className={nameClass}>{name.trim() || "You"}</span>
        <span className="shrink-0">{today ? `${fmt(today.score)} pts` : "not played"}</span>
      </li>
    );
  }

  const top = (board.top ?? []).slice(0, rows);
  const me = board.me ?? null;
  const meInTop = !!me && top.some((r) => sameRow(r, me));
  const row = (r: BoardRow, mine: boolean, key: string, extra = "") => (
    <li key={key} className={`flex items-center gap-2 rounded sm:gap-3 ${rowClass} ${mine ? "bg-gold/25 text-ink/80" : ""} ${extra}`}>
      {/* the rank gets its own column, so a long name wraps under itself and not under the number */}
      <span className={`shrink-0 ${expanded ? "w-6 text-ink/50 sm:w-7" : ""}`}>{r.rank}.</span>
      <span className={`min-w-0 flex-1 ${nameClass}`}>{r.name}</span>
      <span className="shrink-0 whitespace-nowrap text-right">
        {fmt(r.score)} pts
        {/* feet climbed only where there's room for it */}
        {expanded && <span className="ml-2 hidden text-ink/45 sm:inline">{fmt(r.feet)} ft</span>}
      </span>
    </li>
  );

  return (
    <>
      {top.map((r, i) => row(r, !!me && sameRow(r, me), String(i)))}
      {top.length === 0 && <li className={`${rowClass} text-ink/45`}>No climbs yet today. Be the first.</li>}
      {me && !meInTop && row(me, true, "me", "mt-1")}
    </>
  );
}

/** Today's leaderboard, as the side panel on wide screens. Its button opens the full top 10. */
export function LeaderboardPanel(p: BoardProps & { onExpand: () => void }) {
  return (
    <aside className="rounded-md border-2 border-ink/25 bg-surface/55 px-4 py-3 font-mono text-ink/70 backdrop-blur-sm" aria-label="Leaderboard">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[11px] font-bold uppercase tracking-widest text-ink/60">{titleFor(p.launched, p.dayNumber)}</h2>
        <button
          className="-mr-1 rounded p-1 text-ink/50 transition-colors hover:bg-ink/10 hover:text-ink/80"
          onClick={p.onExpand}
          aria-label="Show the full leaderboard"
          title="Show top 10"
        >
          <Maximize2 size={14} />
        </button>
      </div>
      <ol className="mt-2 grid grid-cols-1 gap-1 font-bold">
        <BoardRows {...p} rows={PANEL_ROWS} expanded={false} />
      </ol>
      <p className="mt-2 text-[10px] font-semibold uppercase tracking-wide text-ink/45">{footerFor(p.board)}</p>
    </aside>
  );
}

/** The full board (top 10, whole names, feet climbed), opened from the panel or the phone's trophy button. */
export function LeaderboardModal(p: BoardProps & { open: boolean; onClose: () => void }) {
  return (
    <Modal open={p.open} onClose={p.onClose} title={titleFor(p.launched, p.dayNumber)}>
      <ol className="grid grid-cols-1 gap-1 font-mono font-bold text-ink/80">
        <BoardRows {...p} rows={Number.POSITIVE_INFINITY} expanded />
      </ol>
      <p className="mt-3 font-mono text-[11px] font-semibold uppercase tracking-wide text-ink/50">{footerFor(p.board)}</p>
    </Modal>
  );
}
