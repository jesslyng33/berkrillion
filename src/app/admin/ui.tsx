import Link from "next/link";
import { prettyDate } from "@/lib/daily/calendar";

/** Shared pieces of the private /admin pages (server components only). */

export const withKey = (href: string, key?: string) =>
  key ? `${href}${href.includes("?") ? "&" : "?"}key=${encodeURIComponent(key)}` : href;

export const shortId = (id: string) => id.slice(0, 8);

export const pacificTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit" });

export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-6xl px-5 py-5 text-[var(--ink)]" style={{ background: "var(--canvas)", minHeight: "100vh" }}>
      {children}
    </main>
  );
}

const PAGES = [
  { href: "/admin/players", label: "Players" },
  { href: "/admin/responses", label: "Responses" },
  { href: "/admin/tiers", label: "Tiers" },
] as const;

/** The row of admin page links at the top; `date` carries the picked day across. */
export function AdminNav({ current, adminKey, date }: { current: string; adminKey?: string; date?: string }) {
  return (
    <nav className="mb-4 flex gap-1 border-b border-[var(--line)]">
      {PAGES.map((p) => {
        const href = p.href !== "/admin/tiers" && date ? `${p.href}?date=${date}` : p.href;
        const active = p.href === current;
        return (
          <Link
            key={p.href}
            href={withKey(href, adminKey)}
            className={`-mb-px border-b-2 px-3 py-1.5 text-sm font-semibold ${
              active ? "border-[var(--ink)]" : "border-transparent text-[var(--muted)] hover:text-[var(--ink)]"
            }`}
          >
            {p.label}
          </Link>
        );
      })}
    </nav>
  );
}

export interface DayTab {
  date: string;
  players: number;
}

/** Day picker: one pill per day that has plays, newest first, plus optional extra tabs (e.g. "All time"). */
export function DayTabs({
  base,
  days,
  picked,
  adminKey,
  extra = [],
}: {
  base: string;
  days: readonly DayTab[];
  picked: string;
  adminKey?: string;
  extra?: readonly { value: string; label: string }[];
}) {
  const tabs = [...days.map((d) => ({ value: d.date, label: prettyDate(d.date), count: d.players as number | null })), ...extra.map((e) => ({ ...e, count: null }))];
  return (
    <div className="mb-4 flex flex-wrap gap-1.5">
      {tabs.map((t) => {
        const active = t.value === picked;
        return (
          <Link
            key={t.value}
            href={withKey(`${base}?date=${t.value}`, adminKey)}
            className={`rounded-full border px-2.5 py-0.5 text-xs ${
              active ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--canvas)]" : "border-[var(--line)] hover:border-[var(--ink)]"
            }`}
          >
            {t.label}
            {t.count !== null ? <span className={`ml-1.5 tabular-nums ${active ? "opacity-70" : "text-[var(--muted)]"}`}>{t.count}</span> : null}
          </Link>
        );
      })}
    </div>
  );
}

/** A compact row of numbers: "12 players · 30 games · …". */
export function Stats({ items }: { items: readonly { label: string; value: React.ReactNode }[] }) {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
      {items.map((s) => (
        <span key={s.label}>
          <span className="font-bold tabular-nums">{s.value}</span> <span className="text-[var(--muted)]">{s.label}</span>
        </span>
      ))}
    </div>
  );
}

/** The ▸ that turns when its <details> (marked `group`) opens. */
export function Caret() {
  return <span className="inline-block text-sm leading-none text-[var(--muted)] transition-transform group-open:rotate-90">▶</span>;
}

/** Classes for a <summary> that shouldn't show the browser's own marker. */
export const SUMMARY = "cursor-pointer list-none [&::-webkit-details-marker]:hidden";

export function ErrorPanel({ title, message }: { title: string; message: string }) {
  return (
    <Shell>
      <h1 className="text-xl font-black">{title}</h1>
      <p className="mt-2 font-mono text-sm">{message}</p>
    </Shell>
  );
}

export const PAGE_SIZE = 100;

/** 1-based page number from ?page=, kept within 1..pages. */
export function pageNumber(raw: string | undefined, total: number): number {
  const pages = Math.max(Math.ceil(total / PAGE_SIZE), 1);
  const n = Number.parseInt(raw ?? "1", 10);
  return Number.isFinite(n) ? Math.min(Math.max(n, 1), pages) : 1;
}

export const pageSlice = <T,>(rows: readonly T[], page: number): T[] => rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

/** "1–100 of 1,971 · ← Prev · Next →"; `href(n)` builds the link to page n. */
export function Pager({ page, total, href }: { page: number; total: number; href: (n: number) => string }) {
  const pages = Math.max(Math.ceil(total / PAGE_SIZE), 1);
  if (pages <= 1) return null;
  const from = (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, total);
  const link = (n: number, label: string) =>
    n >= 1 && n <= pages ? (
      <Link href={href(n)} className="rounded border border-[var(--line)] px-2 py-0.5 hover:border-[var(--ink)]">
        {label}
      </Link>
    ) : (
      <span className="rounded border border-transparent px-2 py-0.5 opacity-40">{label}</span>
    );
  return (
    <div className="my-2 flex items-center justify-end gap-2 text-xs">
      <span className="text-[var(--muted)] tabular-nums">
        {from}–{to} of {total.toLocaleString()} · page {page} of {pages}
      </span>
      {link(1, "First")}
      {link(page - 1, "← Prev")}
      {link(page + 1, "Next →")}
      {link(pages, "Last")}
    </div>
  );
}

/** "Data from 9:14 PM · refreshes every minute". */
export function AsOf({ at }: { at: number }) {
  return (
    <p className="mt-3 text-xs text-[var(--muted)]">
      Data from {pacificTime(new Date(at).toISOString())} PT · re-read from Supabase at most once a minute
    </p>
  );
}
