"use client";

import { Swords } from "lucide-react";
import { useMemo, useState } from "react";
import {
  BADGES,
  buildBoard,
  DIVISIONS,
  divisionFor,
  divisionProgress,
  expectedDailyScore,
  FACTIONS,
  GHOSTS,
  weeklyLpFrom,
  type BoardTab,
  type Faction,
} from "@/lib/ranked";
import { useGameStore } from "@/store/useGameStore";
import { DivisionEmblem, fmt, Modal } from "./ui";

type View = "ladder" | "board" | "badges";

const TAB_LABEL: Record<BoardTab, string> = { daily: "Daily Climb", weekly: "Weekly Ranked", alltime: "All-Time MMR" };
const TAB_UNIT: Record<BoardTab, string> = { daily: "pts", weekly: "LP", alltime: "MMR" };

export default function RankedModal({
  open,
  onClose,
  todayKey,
  onGauntlet,
}: {
  open: boolean;
  onClose: () => void;
  todayKey: string;
  onGauntlet: () => void;
}) {
  const { mmr, peakMmr, history, lpLog, badges, career, faction, setFaction } = useGameStore();
  const [view, setView] = useState<View>("ladder");
  const [tab, setTab] = useState<BoardTab>("daily");
  const [filter, setFilter] = useState<Faction | "All">("All");

  const div = divisionFor(mmr);
  const next = DIVISIONS[div.id + 1];
  const rows = useMemo(
    () =>
      buildBoard(
        tab,
        filter,
        { handle: "@you", faction, mmr, dailyScore: history[todayKey]?.score ?? null, weeklyLp: weeklyLpFrom(lpLog, todayKey) },
        todayKey,
      ),
    [tab, filter, faction, mmr, history, lpLog, todayKey],
  );

  return (
    <Modal open={open} onClose={onClose} title="Ranked Ladder" wide>
      <div className="mb-4 flex gap-2" role="tablist" aria-label="Ranked sections">
        {(["ladder", "board", "badges"] as View[]).map((v) => (
          <button
            key={v}
            role="tab"
            aria-selected={view === v}
            className={`btn btn-sm flex-1 ${view === v ? "btn-blue" : ""}`}
            onClick={() => setView(v)}
          >
            {v === "ladder" ? "Ladder" : v === "board" ? "Leaderboard" : `Badges ${badges.length}/${BADGES.length}`}
          </button>
        ))}
      </div>

      {view === "ladder" && (
        <div className="grid gap-4">
          <div className="flex items-center gap-4 rounded-lg border-2 border-ink bg-canvas p-3">
            <DivisionEmblem id={div.id} size={72} />
            <div className="min-w-0 flex-1">
              <p className="font-display text-2xl font-black leading-tight">{div.name}</p>
              <p className="font-mono text-sm font-bold">
                {fmt(mmr)} MMR <span className="font-medium text-muted">· peak {fmt(peakMmr)}</span>
              </p>
              <div className="mt-2 h-3 overflow-hidden rounded-full border-2 border-ink bg-surface">
                <div className="h-full" style={{ width: `${divisionProgress(mmr) * 100}%`, background: div.color }} />
              </div>
              <p className="mt-1 text-xs font-semibold text-muted">
                {next ? `${fmt(next.min - mmr)} LP to ${next.name}` : "Top 500 territory. Defend it."}
              </p>
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-lg border-2 border-ink p-3">
              <p className="text-sm font-extrabold">Ranked Daily Climb</p>
              <p className="mt-1 text-xs font-medium text-muted">
                Your first run of today&apos;s seven counts: +15 to +45 LP. Your division expects about{" "}
                <span className="font-mono font-bold text-ink">{expectedDailyScore(mmr)}</span> pts.
              </p>
            </div>
            <div className="rounded-lg border-2 border-ink p-3">
              <p className="text-sm font-extrabold">Ranked Gauntlet</p>
              <p className="mt-1 text-xs font-medium text-muted">
                Five prompts against a ghost rival. Win or lose LP, unlimited runs. Record: {career.gauntletWins}W–
                {career.gauntletLosses}L.
              </p>
              <button className="btn btn-gold btn-sm mt-2" onClick={onGauntlet}>
                <Swords size={14} /> Queue a match
              </button>
            </div>
          </div>

          <ol className="grid gap-1.5">
            {[...DIVISIONS].reverse().map((d) => (
              <li
                key={d.id}
                className={`flex items-center gap-3 rounded-lg border-2 px-3 py-1.5 ${d.id === div.id ? "border-ink bg-gold/25" : "border-line"}`}
              >
                <DivisionEmblem id={d.id} size={34} />
                <span className="min-w-0 flex-1 truncate text-sm font-bold">
                  {d.name}
                  {d.id === 6 && <span className="ml-1 text-xs font-semibold text-muted">(Top 500)</span>}
                </span>
                <span className="font-mono text-xs font-semibold text-muted">
                  {Number.isFinite(d.max) ? `${fmt(d.min)} – ${fmt(d.max - 1)}` : `${fmt(d.min)}+`}
                </span>
              </li>
            ))}
          </ol>

          <div>
            <p className="mb-1.5 text-[10px] font-extrabold uppercase tracking-widest text-muted">Ghost rivals in the queue</p>
            <ul className="grid gap-1.5 sm:grid-cols-2">
              {GHOSTS.map((g) => (
                <li key={g.handle} className="rounded-lg border-2 border-line p-2">
                  <p className="font-mono text-xs font-bold">{g.handle}</p>
                  <p className="text-xs font-medium text-muted">{g.blurb}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {view === "board" && (
        <div className="grid gap-3">
          <div className="flex gap-2" role="tablist" aria-label="Leaderboard period">
            {(Object.keys(TAB_LABEL) as BoardTab[]).map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} className={`btn btn-sm flex-1 ${tab === t ? "btn-gold" : ""}`} onClick={() => setTab(t)}>
                {TAB_LABEL[t]}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5" aria-label="Neighborhood filter">
            {(["All", ...FACTIONS] as (Faction | "All")[]).map((f) => (
              <button
                key={f}
                aria-pressed={filter === f}
                className={`pill focusable cursor-pointer ${filter === f ? "bg-ink text-surface" : "bg-surface"}`}
                onClick={() => setFilter(f)}
              >
                {f === "All" ? "All Berkeley" : f}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold text-muted">
            You rep
            <select
              className="focusable rounded-md border-2 border-ink bg-surface px-2 py-1 text-xs font-bold text-ink"
              value={faction}
              onChange={(e) => setFaction(e.target.value as Faction)}
            >
              {FACTIONS.map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          </label>
          <ol className="grid gap-1">
            {rows.map((r) => (
              <li
                key={r.handle}
                className={`grid grid-cols-[2rem_auto_1fr_auto] items-center gap-2 rounded-md border-2 px-2 py-1 ${r.isPlayer ? "border-ink bg-gold/30" : "border-line"}`}
              >
                <span className="font-mono text-xs font-bold text-muted">{r.rank}</span>
                <DivisionEmblem id={divisionFor(r.mmr).id} size={24} />
                <span className="min-w-0 truncate font-mono text-xs font-bold">
                  {r.handle}
                  <span className="ml-1.5 font-sans font-medium text-muted">{r.faction}</span>
                </span>
                <span className="font-mono text-sm font-extrabold">
                  {fmt(r.value)} <span className="text-[10px] font-semibold text-muted">{TAB_UNIT[tab]}</span>
                </span>
              </li>
            ))}
          </ol>
          {tab === "daily" && !history[todayKey] && (
            <p className="text-xs font-semibold text-muted">Finish today&apos;s Daily Climb to place on this board.</p>
          )}
          <p className="text-[11px] font-medium text-muted">
            Ghost league: these rivals are simulated on your device, seeded by the date. There is no server, so no real
            players appear here.
          </p>
        </div>
      )}

      {view === "badges" && (
        <ul className="grid gap-2 sm:grid-cols-2">
          {BADGES.map((b) => {
            const has = badges.includes(b.id);
            return (
              <li key={b.id} className={`flex items-center gap-3 rounded-lg border-2 p-2.5 ${has ? "border-ink bg-gold/25" : "border-line opacity-60"}`}>
                <span className={`text-2xl ${has ? "" : "grayscale"}`} aria-hidden>
                  {b.emoji}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-extrabold">
                    {b.name} {has ? "" : "· locked"}
                  </span>
                  <span className="block text-xs font-medium text-muted">{b.how}</span>
                </span>
              </li>
            );
          })}
          <li className="rounded-lg border-2 border-line p-2.5 text-xs font-semibold text-muted sm:col-span-2">
            Career: {career.runs} runs · {fmt(career.totalPts)} pts · best {fmt(career.bestScore)} · {career.berkrillions} ✨
          </li>
        </ul>
      )}
    </Modal>
  );
}
