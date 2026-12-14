import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { adminAllowed } from "@/lib/admin/access";
import { cachedAt, dayKey, DAYS_KEY, dayStandings, latestPlayedDate, playedDays } from "@/lib/admin/players.server";
import { summarizeResponses, type PromptResponses } from "@/lib/admin/responses";
import { promptInfoFor } from "@/lib/admin/responses.server";
import { prettyDate } from "@/lib/daily/calendar";
import { supabaseServer } from "@/lib/leaderboard/server";
import Link from "next/link";
import { AdminNav, AsOf, Caret, DayTabs, ErrorPanel, Shell, Stats, SUMMARY, withKey } from "../ui";

/**
 * Private: a day's answers question by question, like a form's Responses tab. /admin/responses shows the newest
 * day; ?date=YYYY-MM-DD picks one, and &q=<prompt id> opens one question with every answer. Uses each player's
 * ranked climb. Same access rule as /admin/players.
 */

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Responses · admin", robots: { index: false, follow: false } };

type Search = { searchParams: Promise<{ key?: string; date?: string; q?: string }> };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);

export default async function AdminResponsesPage({ searchParams }: Search) {
  const { key, date, q } = await searchParams;
  if (!adminAllowed()) notFound();
  const db = supabaseServer();
  if (!db) return <ErrorPanel title="Supabase isn't configured" message="Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY." />;
  try {
    const picked = date && DATE_RE.test(date) ? date : ((await latestPlayedDate(db)) ?? undefined);
    const [days, entries, prompts] = await Promise.all([
      playedDays(db),
      picked ? dayStandings(db, picked) : [],
      picked ? promptInfoFor(picked) : [],
    ]);
    const sections = picked ? summarizeResponses(prompts, entries) : [];
    const one = sections.find((s) => s.promptId === q);
    return (
      <Shell>
        <AdminNav current="/admin/responses" adminKey={key} date={picked} />
        <h1 className="mb-3 text-2xl font-black">Responses</h1>
        <DayTabs base="/admin/responses" days={days} picked={picked ?? ""} adminKey={key} />
        {!picked ? (
          <p className="text-sm text-[var(--muted)]">Nobody has played yet.</p>
        ) : q && one ? (
          <QuestionPage date={picked} n={sections.indexOf(one) + 1} s={one} adminKey={key} />
        ) : (
          <Day date={picked} players={entries.length} sections={sections} adminKey={key} />
        )}
        <AsOf at={cachedAt(DAYS_KEY, ...(picked ? [dayKey(picked)] : []))} />
      </Shell>
    );
  } catch (err) {
    console.error("[berkrillion] admin responses read failed", err);
    return <ErrorPanel title="Couldn't load responses" message={(err as Error).message} />;
  }
}

/** caret · Q# · question · responses · on the list · avg pts · top answer */
const ROW = "grid grid-cols-[1rem_2.25rem_minmax(0,1fr)_4.5rem_4.5rem_3.5rem_minmax(0,11rem)] items-center gap-3";

function Day({ date, players, sections, adminKey }: { date: string; players: number; sections: PromptResponses[]; adminKey?: string }) {
  const answered = sections.reduce((n, s) => n + s.total, 0);
  const matched = sections.reduce((n, s) => n + s.matchedCount, 0);
  return (
    <section>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-bold">{prettyDate(date)}</h2>
        <Stats
          items={[
            { label: "players", value: players },
            { label: "answers", value: answered },
            { label: "on the list", value: `${pct(matched, answered)}%` },
          ]}
        />
      </div>
      <div className="overflow-hidden rounded-md border border-[var(--line)] text-sm">
        <div className={`${ROW} border-b border-[var(--line)] px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]`}>
          <span />
          <span>#</span>
          <span>Question</span>
          <span className="text-right">Answers</span>
          <span className="text-right">On list</span>
          <span className="text-right">Avg</span>
          <span>Top answer</span>
        </div>
        {sections.map((s, i) => (
          <Question key={s.promptId} n={i + 1} s={s} href={questionHref(date, s.promptId, adminKey)} />
        ))}
      </div>
      <p className="mt-2 text-xs text-[var(--muted)]">Click a question to see all its answers. Uses each player&apos;s ranked climb (no replays).</p>
    </section>
  );
}

function Question({ n, s, href }: { n: number; s: PromptResponses; href: string }) {
  const top = s.counted[0];
  return (
    <details className="group border-b border-[var(--line)] last:border-b-0">
      <summary className={`${ROW} ${SUMMARY} px-3 py-1.5 hover:bg-[var(--line)]/40 group-open:bg-[var(--line)]/40`}>
        <Caret />
        <span className="font-semibold tabular-nums">Q{n}</span>
        <span className="min-w-0 truncate" title={`${s.text} (${s.promptId})`}>
          {s.category ? <span className="mr-1.5 text-xs uppercase tracking-wide text-[var(--muted)]">{s.category}</span> : null}
          {s.text}
        </span>
        <span className="text-right tabular-nums">{s.total}</span>
        <span className="text-right tabular-nums">{s.total ? `${pct(s.matchedCount, s.total)}%` : "—"}</span>
        <span className="text-right tabular-nums">{s.total ? s.averagePts : "—"}</span>
        <span className="min-w-0 truncate text-[var(--muted)]">{top ? `${top.name} (${top.count})` : "—"}</span>
      </summary>
      <div className="bg-[var(--line)]/20 px-3 pb-3 pl-12 pt-2">
        <p className="mb-3 text-sm">
          {s.text} <span className="font-mono text-xs text-[var(--muted)]">{s.promptId}</span>
        </p>
        {s.total ? (
          <>
            <div className="grid gap-5 md:grid-cols-2">
              <Counted s={s} />
              <Missed s={s} />
            </div>
            <Link href={href} className="mt-3 inline-block text-sm font-semibold underline">
              Each player&apos;s answer ({s.total}) →
            </Link>
          </>
        ) : (
          <p className="text-sm text-[var(--muted)]">No answers yet.</p>
        )}
      </div>
    </details>
  );
}

function Bar({ count, of, color }: { count: number; of: number; color: string }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded bg-[var(--line)]/60">
      <div className="h-full rounded" style={{ width: `${pct(count, of)}%`, background: color }} />
    </div>
  );
}

type TallyRow = { label: string; count: number; extra?: string };

function Tally({ title, rows, color, limit }: { title: React.ReactNode; rows: TallyRow[]; color: string; limit?: number }) {
  const top = rows[0]?.count ?? 0;
  const shown = limit ? rows.slice(0, limit) : rows;
  return (
    <div>
      <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">{title}</h3>
      {rows.length ? (
        <ul className="max-h-72 space-y-1 overflow-y-auto pr-2 text-sm">
          {shown.map((r) => (
            <li key={r.label}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="truncate">{r.label}</span>
                <span className="shrink-0 text-xs tabular-nums text-[var(--muted)]">
                  {r.count}
                  {r.extra ? ` · ${r.extra}` : ""}
                </span>
              </div>
              <Bar count={r.count} of={top} color={color} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-[var(--muted)]">None.</p>
      )}
      {rows.length > shown.length ? (
        <p className="mt-1 text-xs text-[var(--muted)]">+{rows.length - shown.length} more</p>
      ) : null}
    </div>
  );
}

function Counted({ s, limit }: { s: PromptResponses; limit?: number }) {
  const rows = s.counted.map((c) => ({ label: c.name, count: c.count, extra: `${c.pts} pts` }));
  return <Tally title={`Scored (${s.matchedCount})`} rows={rows} color="var(--blue)" limit={limit} />;
}

function Missed({ s, limit }: { s: PromptResponses; limit?: number }) {
  const rows = s.unmatched.map((u) => ({ label: `“${u.typed}”`, count: u.count }));
  return <Tally title={`Not on the list (${s.total - s.matchedCount}) · alias candidates`} rows={rows} color="var(--crimson)" limit={limit} />;
}

function Individual({ s }: { s: PromptResponses }) {
  return (
    <details className="group mt-6">
      <summary className={`${SUMMARY} text-xs font-semibold uppercase tracking-wide text-[var(--muted)] hover:text-[var(--ink)]`}>
        <Caret /> Each player&apos;s answer ({s.total})
      </summary>
      <table className="mt-1 w-full text-sm">
        <tbody>
          {s.responses.map((r, i) => (
            <tr key={`${r.playerId}-${i}`} className="border-t border-[var(--line)]">
              <td className="w-1/4 py-1 pr-3 font-medium">{r.name}</td>
              <td className="py-1 pr-3">“{r.typed}”</td>
              <td className="py-1 pr-3">{r.matched ?? <span className="text-[var(--crimson)]">no match</span>}</td>
              <td className="w-12 py-1 text-right tabular-nums">{r.pts}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

const questionHref = (date: string, id: string, adminKey?: string) =>
  withKey(`/admin/responses?date=${date}&q=${encodeURIComponent(id)}`, adminKey);

/** One question, everything: full tallies and each player's answer. */
function QuestionPage({ date, n, s, adminKey }: { date: string; n: number; s: PromptResponses; adminKey?: string }) {
  return (
    <section>
      <Link href={withKey(`/admin/responses?date=${date}`, adminKey)} className="text-sm underline">
        ← All questions for {prettyDate(date)}
      </Link>
      <div className="mt-3 mb-4">
        <div className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
          Q{n}
          {s.category ? ` · ${s.category}` : ""} · <span className="font-mono normal-case">{s.promptId}</span>
        </div>
        <h2 className="mt-0.5 text-lg font-bold">{s.text}</h2>
        <Stats
          items={[
            { label: "answers", value: s.total },
            { label: "on the list", value: `${pct(s.matchedCount, s.total)}%` },
            { label: "avg pts", value: s.averagePts },
            { label: "different misses", value: s.unmatched.length },
          ]}
        />
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <Counted s={s} />
        <Missed s={s} />
      </div>
      <Individual s={s} />
    </section>
  );
}
