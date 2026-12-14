import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { adminAllowed } from "@/lib/admin/access";
import { adminData, answersFor, dayGroups, groupByTier, TIER_ORDER, type AdminAnswer, type AdminData, type PromptRow } from "@/lib/admin/tiers";
import { contentStore } from "@/lib/content/server";
import { prettyDate } from "@/lib/daily/calendar";
import { AdminNav } from "../ui";

/**
 * Private: every prompt's tier buckets. /admin/tiers lists prompts by day; ?id=<prompt id> shows one prompt's answers
 * by tier. Opens only under `npm run dev` (404 on the live site). Not linked anywhere.
 */

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Tiers · admin", robots: { index: false, follow: false } };

type Search = { searchParams: Promise<{ key?: string; id?: string }> };

const TIER_COLOR: Record<string, string> = {
  "One in a Krillion": "#7c3aed",
  "Deep Cut": "var(--crimson)",
  Rare: "var(--gold)",
  Schooler: "var(--blue)",
  "Too Clever": "var(--mist)",
  Plankton: "var(--moss)",
};

const withKey = (href: string, key?: string) => (key ? `${href}${href.includes("?") ? "&" : "?"}key=${encodeURIComponent(key)}` : href);

export default async function AdminTiersPage({ searchParams }: Search) {
  const { key, id } = await searchParams;
  if (!adminAllowed()) notFound();
  // Owner-only and rare, so this one does load the whole bank.
  let data: AdminData;
  try {
    data = adminData(await contentStore().files());
  } catch (err) {
    return (
      <main className="mx-auto max-w-3xl p-6 text-[var(--ink)]" style={{ background: "var(--canvas)", minHeight: "100vh" }}>
        <h1 className="text-xl font-black">Couldn&apos;t load the prompt bank</h1>
        <p className="mt-2 font-mono text-sm">{(err as Error).message}</p>
        <p className="mt-4 text-sm text-[var(--muted)]">
          Locally, run <code>npm run content:pull</code>. In production, check that supabase/migrations/004_content.sql has run and that{" "}
          <code>npm run content:push</code> has uploaded the bank.
        </p>
      </main>
    );
  }
  return (
    <main className="mx-auto max-w-6xl p-6 text-[var(--ink)]" style={{ background: "var(--canvas)", minHeight: "100vh" }}>
      <AdminNav current="/admin/tiers" adminKey={key} />
      {id ? <PromptDetail data={data} id={id} adminKey={key} /> : <Overview data={data} adminKey={key} />}
    </main>
  );
}

function TierBar({ row }: { row: PromptRow }) {
  return (
    <div className="flex h-2 w-40 overflow-hidden rounded" title={TIER_ORDER.map((t) => `${t}: ${row.counts[t]}`).join(" · ")}>
      {TIER_ORDER.map((t) => (
        <span key={t} style={{ width: `${(row.counts[t] / Math.max(row.total, 1)) * 100}%`, background: TIER_COLOR[t] }} />
      ))}
    </div>
  );
}

function PromptTable({ rows, adminKey, showDays }: { rows: PromptRow[]; adminKey?: string; showDays?: boolean }) {
  return (
    <table className="w-full text-sm">
      <thead className="text-left text-[var(--muted)]">
        <tr>
          <th className="w-24 py-1 pr-3">Category</th>
          <th className="pr-3">Prompt</th>
          {showDays ? <th className="pr-3">Also on days</th> : null}
          <th className="pr-3 text-right">Total</th>
          {TIER_ORDER.map((t) => (
            <th key={t} className="w-10 pr-2 text-right" style={{ color: TIER_COLOR[t] }} title={t}>
              {t.split(" ").map((w) => w[0]).join("")}
            </th>
          ))}
          <th className="w-40" />
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} className="border-t border-[var(--line)]">
            <td className="py-1 pr-3 text-[var(--muted)]">{r.category}</td>
            <td className="pr-3">
              <Link className="underline" href={withKey(`/admin/tiers?id=${encodeURIComponent(r.id)}`, adminKey)}>
                {r.text}
              </Link>
            </td>
            {showDays ? <td className="pr-3 tabular-nums text-[var(--muted)]">{r.days.join(", ") || "—"}</td> : null}
            <td className="pr-3 text-right tabular-nums">{r.total}</td>
            {TIER_ORDER.map((t) => (
              <td key={t} className="pr-2 text-right tabular-nums">{r.counts[t] || ""}</td>
            ))}
            <td>
              <TierBar row={r} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Overview({ data, adminKey }: { data: AdminData; adminKey?: string }) {
  const { days, unscheduled } = dayGroups(data, 30);
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">Tier buckets</h1>
      <p className="mb-4 text-sm text-[var(--muted)]">
        Each day's prompts, in the order that day asks them (first 30 days). Click a prompt to see its answers by tier.
      </p>
      {days.map((d) => (
        <section key={d.day} className="mb-6">
          <h2 className="mb-1 text-lg font-semibold">
            Day {d.day} <span className="text-sm font-normal text-[var(--muted)]">· {prettyDate(d.date)}</span>
          </h2>
          <PromptTable rows={d.prompts} adminKey={adminKey} showDays />
        </section>
      ))}
      {unscheduled.length ? (
        <section className="mb-6">
          <h2 className="mb-1 text-lg font-semibold">Not scheduled in the first 30 days</h2>
          <PromptTable rows={unscheduled} adminKey={adminKey} />
        </section>
      ) : null}
    </>
  );
}

function AnswerItem({ a }: { a: AdminAnswer }) {
  const detail = [a.note, a.aliases?.length ? `aliases: ${a.aliases.join(", ")}` : "", a.source ?? ""].filter(Boolean).join("\n");
  return (
    <li className="break-inside-avoid py-0.5" title={detail}>
      {a.locked ? <span title="locked: the pipeline won't move it">🔒 </span> : null}
      {a.source ? (
        <a className="hover:underline" href={a.source} target="_blank" rel="noreferrer noopener">
          {a.name}
        </a>
      ) : (
        a.name
      )}
      {a.note ? <span className="text-xs text-[var(--muted)]"> · {a.note}</span> : null}
    </li>
  );
}

function PromptDetail({ data, id, adminKey }: { data: AdminData; id: string; adminKey?: string }) {
  const answers = answersFor(data, id);
  const prompt = data.bank.promptsById.get(id);
  if (!answers || !prompt) notFound();
  const groups = groupByTier(answers);
  return (
    <>
      <Link className="text-sm underline" href={withKey("/admin/tiers", adminKey)}>
        ← all prompts
      </Link>
      <h1 className="mb-1 mt-2 text-2xl font-bold">{prompt.text}</h1>
      <p className="mb-4 text-sm text-[var(--muted)]">
        {id} · {answers.length} answers · within a tier, names are in the file's order (the ranking's evidence order). Hover a name for its note,
        aliases and source.
      </p>
      {groups.map((g) => (
        <section key={g.tier} className="mb-6">
          <h2 className="mb-2 border-b-2 pb-1 text-lg font-semibold" style={{ borderColor: TIER_COLOR[g.tier], color: TIER_COLOR[g.tier] }}>
            {g.tier} <span className="text-sm font-normal text-[var(--muted)]">· {g.points} pts · {g.answers.length}</span>
          </h2>
          {g.answers.length ? (
            <ol className="columns-1 gap-6 text-sm sm:columns-2 lg:columns-3">
              {g.answers.map((a) => (
                <AnswerItem key={a.name} a={a} />
              ))}
            </ol>
          ) : (
            <p className="text-sm text-[var(--muted)]">None.</p>
          )}
        </section>
      ))}
    </>
  );
}
