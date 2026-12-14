import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { adminAllowed } from "@/lib/admin/access";
import { ALL_TIME_KEY, allTimeStandings, cachedAt, dayKey, dayStandings, latestPlayedDate, type DayEntry, type Standings } from "@/lib/admin/players.server";
import type { PlayerRow } from "@/lib/admin/players";
import type { PromptInfo } from "@/lib/admin/responses";
import { promptInfoFor } from "@/lib/admin/responses.server";
import { prettyDate } from "@/lib/daily/calendar";
import { supabaseServer } from "@/lib/leaderboard/server";
import { AdminNav, AsOf, Caret, DayTabs, ErrorPanel, pacificTime, Pager, pageNumber, pageSlice, Shell, shortId, Stats, SUMMARY, withKey } from "../ui";

/**
 * Private: who played. /admin/players shows the newest day's full board (every name, score and what they typed);
 * ?date=YYYY-MM-DD picks a day, ?date=all the all-time totals. Opens only under `npm run dev`
 * (404 on the live site). Not linked anywhere.
 */

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Players · admin", robots: { index: false, follow: false } };

type Search = { searchParams: Promise<{ key?: string; date?: string; page?: string }> };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ALL = "all";

/** caret · # · name · score · feet · finished · replays */
const DAY_COLS = "grid grid-cols-[1rem_2rem_minmax(0,1fr)_4rem_3.5rem_5rem_4rem] items-center gap-3";

export default async function AdminPlayersPage({ searchParams }: Search) {
  const { key, date, page } = await searchParams;
  if (!adminAllowed()) notFound();
  const db = supabaseServer();
  if (!db) return <ErrorPanel title="Supabase isn't configured" message="Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY." />;
  try {
    // Everything at once: the all-time totals and the picked day (the newest one unless ?date= says otherwise).
    const picked = date === ALL ? ALL : date && DATE_RE.test(date) ? date : (await latestPlayedDate(db)) ?? ALL;
    const pageHref = (n: number) => withKey(`/admin/players?date=${picked}&page=${n}`, key);
    const [standings, day, prompts] = await Promise.all([
      allTimeStandings(db),
      picked === ALL ? null : dayStandings(db, picked),
      picked === ALL ? [] : promptInfoFor(picked),
    ]);
    return (
      <Shell>
        <AdminNav current="/admin/players" adminKey={key} date={picked === ALL ? undefined : picked} />
        <Header standings={standings} picked={picked} adminKey={key} />
        {day ? (
          <DayBoard date={picked} entries={day} prompts={prompts} page={pageNumber(page, day.length)} pageHref={pageHref} />
        ) : (
          <AllTime rows={standings.allTime} page={pageNumber(page, standings.allTime.length)} pageHref={pageHref} />
        )}
        <AsOf at={cachedAt(ALL_TIME_KEY, ...(picked === ALL ? [] : [dayKey(picked)]))} />
      </Shell>
    );
  } catch (err) {
    console.error("[berkrillion] admin players read failed", err);
    return <ErrorPanel title="Couldn't load players" message={(err as Error).message} />;
  }
}

function Header({ standings, picked, adminKey }: { standings: Standings; picked: string; adminKey?: string }) {
  return (
    <>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-black">Players</h1>
        <Stats
          items={[
            { label: "players", value: standings.allTime.length },
            { label: "finished games", value: standings.games },
            { label: "days", value: standings.days.length },
          ]}
        />
      </div>
      <DayTabs base="/admin/players" days={standings.days} picked={picked} adminKey={adminKey} extra={[{ value: ALL, label: "All time" }]} />
    </>
  );
}

type Paged = { page: number; pageHref: (n: number) => string };

function DayBoard({ date, entries, prompts, page, pageHref }: { date: string; entries: DayEntry[]; prompts: PromptInfo[] } & Paged) {
  if (!entries.length) return <p className="text-sm text-[var(--muted)]">Nobody has a ranked climb on {prettyDate(date)}.</p>;
  const hidden = entries.filter((e) => e.hidden).length;
  const textOf = new Map(prompts.map((p) => [p.id, p.text]));
  return (
    <section>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-bold">{prettyDate(date)}</h2>
        <p className="text-sm text-[var(--muted)]">
          {entries.length} played{hidden ? ` · ${hidden} hidden from the public board` : ""} · click a row to see their answers
        </p>
      </div>
      <Pager page={page} total={entries.length} href={pageHref} />
      <div className="overflow-hidden rounded-md border border-[var(--line)] text-sm">
        <div className={`${DAY_COLS} border-b border-[var(--line)] px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]`}>
          <span />
          <span>#</span>
          <span>Name</span>
          <span className="text-right">Score</span>
          <span className="text-right">Feet</span>
          <span className="text-right">Finished</span>
          <span className="text-right">Replays</span>
        </div>
        {pageSlice(entries, page).map((e) => (
          <details key={e.playerId} className="group border-b border-[var(--line)] last:border-b-0">
            <summary className={`${DAY_COLS} ${SUMMARY} px-3 py-1 hover:bg-[var(--line)]/40 group-open:bg-[var(--line)]/40`}>
              <Caret />
              <span className="font-semibold tabular-nums">{e.rank}</span>
              <span className="flex min-w-0 items-center gap-2" title={e.playerId}>
                <span className="truncate font-medium">{e.name}</span>
                <span className="shrink-0 font-mono text-xs text-[var(--muted)]">{shortId(e.playerId)}</span>
                {e.hidden ? (
                  <span
                    className="shrink-0 rounded bg-[var(--crimson)] px-1.5 py-0.5 text-xs text-white"
                    title="Off the public board: too many One in a Krillion answers"
                  >
                    hidden · {e.krillions} krillions
                  </span>
                ) : null}
              </span>
              <span className="text-right font-semibold tabular-nums">{e.score}</span>
              <span className="text-right tabular-nums">{e.feet}</span>
              <span className="text-right tabular-nums text-[var(--muted)]">{pacificTime(e.at)}</span>
              <span className="text-right tabular-nums">{e.extraGames || "—"}</span>
            </summary>
            <Answers entry={e} textOf={textOf} />
          </details>
        ))}
      </div>
      <p className="mt-2 text-xs text-[var(--muted)]">Finished times are Pacific.</p>
    </section>
  );
}

function Answers({ entry, textOf }: { entry: DayEntry; textOf: Map<string, string> }) {
  if (!entry.answers.length) return <p className="px-3 pb-2 pl-12 text-xs text-[var(--muted)]">No answers saved for this climb.</p>;
  return (
    <div className="bg-[var(--line)]/20 px-3 pb-3 pl-12 pt-1">
      <table className="w-full text-xs">
        <thead className="text-left text-[var(--muted)]">
          <tr>
            <th className="w-[40%] py-1 font-semibold">Question</th>
            <th className="py-1 font-semibold">Typed</th>
            <th className="py-1 font-semibold">Counted as</th>
            <th className="py-1 text-right font-semibold">Pts</th>
          </tr>
        </thead>
        <tbody>
          {entry.answers.map((a, i) => (
            <tr key={`${a.promptId}-${i}`} className="border-t border-[var(--line)] align-top">
              <td className="py-1 pr-3">{textOf.get(a.promptId) ?? <span className="font-mono text-[var(--muted)]">{a.promptId}</span>}</td>
              <td className="py-1 pr-3">“{a.typed}”</td>
              <td className="py-1 pr-3">
                {a.matched ? (
                  <>
                    {a.matched}
                    {a.via === "live" ? <span className="ml-1 text-[var(--muted)]">(live check)</span> : null}
                  </>
                ) : (
                  <span className="text-[var(--crimson)]">no match</span>
                )}
              </td>
              <td className="py-1 text-right font-semibold tabular-nums">{a.pts}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AllTime({ rows, page, pageHref }: { rows: PlayerRow[] } & Paged) {
  return (
    <section>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-bold">All time</h2>
        <p className="text-sm text-[var(--muted)]">Total of each day&apos;s ranked climb</p>
      </div>
      <Pager page={page} total={rows.length} href={pageHref} />
      <div className="overflow-x-auto rounded-md border border-[var(--line)]">
        <table className="w-full text-sm">
          <thead className="border-b border-[var(--line)] text-left text-xs uppercase tracking-wide text-[var(--muted)]">
            <tr>
              <th className="w-12 px-3 py-1 font-semibold">#</th>
              <th className="py-1 font-semibold">Name</th>
              <th className="px-3 py-1 text-right font-semibold">Total</th>
              <th className="px-3 py-1 text-right font-semibold">Days</th>
              <th className="px-3 py-1 text-right font-semibold">Avg</th>
              <th className="px-3 py-1 text-right font-semibold">Best</th>
              <th className="px-3 py-1 text-right font-semibold">Games</th>
              <th className="px-3 py-1 font-semibold">Last played</th>
            </tr>
          </thead>
          <tbody>
            {pageSlice(rows, page).map((r) => (
              <tr key={r.playerId} className="border-b border-[var(--line)] last:border-b-0 hover:bg-[var(--line)]/40">
                <td className="px-3 py-1 font-semibold tabular-nums">{r.rank}</td>
                <td className="py-1" title={r.playerId}>
                  <span className="font-medium">{r.name}</span>{" "}
                  <span className="font-mono text-xs text-[var(--muted)]">{shortId(r.playerId)}</span>
                  {r.otherNames.length ? <span className="text-xs text-[var(--muted)]"> · was {r.otherNames.join(", ")}</span> : null}
                </td>
                <td className="px-3 py-1 text-right font-semibold tabular-nums">{r.total}</td>
                <td className="px-3 py-1 text-right tabular-nums">{r.days}</td>
                <td className="px-3 py-1 text-right tabular-nums">{r.average}</td>
                <td className="px-3 py-1 text-right tabular-nums">{r.best}</td>
                <td className="px-3 py-1 text-right tabular-nums">{r.games}</td>
                <td className="whitespace-nowrap px-3 py-1 tabular-nums">{r.lastPlayed ? prettyDate(r.lastPlayed) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
