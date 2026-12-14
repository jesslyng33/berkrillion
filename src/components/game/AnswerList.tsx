"use client";

import { useEffect, useMemo, useState } from "react";
import { prettyName, tierInfo } from "@/lib/game/resolver";
import { fmt } from "@/components/ui";

/** [name, points, note?] as /api/answers sends it. Only 100-point answers carry a note. */
type AnswerRow = [string, number, string?];

/** Tiers in filter order, rarest first. */
const TIER_ORDER = [100, 85, 60, 30, 15, 10];
const PAGE = 100;

/** Already-loaded lists, so closing and reopening a row doesn't fetch again. */
const loaded = new Map<string, AnswerRow[]>();

const norm = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Tier colour as readable text on the card (the raw stamp colours are too faint or too dark as text). */
const tierText = (pts: number) => `color-mix(in srgb, ${tierInfo(pts).color} 72%, var(--ink))`;

/**
 * Every answer on one prompt's list, opened from a results row: tier filters with counts, a search box, and the list
 * (rarest first, then A–Z). The list is fetched from the server only now, for a saved climb.
 */
export default function AnswerList({ runId, promptId, yours }: { runId: string; promptId: string; yours: string | null }) {
  const key = `${runId}:${promptId}`;
  const [answers, setAnswers] = useState<AnswerRow[] | null>(loaded.get(key) ?? null);
  const [failed, setFailed] = useState(false);
  const [tier, setTier] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);

  useEffect(() => {
    if (answers) return;
    let live = true;
    fetch(`/api/answers?run=${encodeURIComponent(runId)}&prompt=${encodeURIComponent(promptId)}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((data: { answers?: AnswerRow[] }) => {
        if (!live) return;
        if (!Array.isArray(data.answers)) throw new Error("no answers");
        loaded.set(key, data.answers);
        setAnswers(data.answers);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [answers, key, runId, promptId]);

  const counts = useMemo(() => {
    const c = new Map<number, number>();
    for (const [, pts] of answers ?? []) c.set(pts, (c.get(pts) ?? 0) + 1);
    return c;
  }, [answers]);

  const filtered = useMemo(() => {
    const q = norm(query);
    return (answers ?? []).filter(([name, pts]) => (tier === null || pts === tier) && (!q || norm(name).includes(q)));
  }, [answers, tier, query]);

  // A new filter or search starts from the top of the list again.
  useEffect(() => setShown(PAGE), [tier, query]);

  if (failed) return <p className="px-4 pb-3 text-xs text-muted sm:px-5">Couldn&apos;t load the answers. Try again later.</p>;
  if (!answers) return <p className="px-4 pb-3 text-xs text-muted sm:px-5">Loading answers…</p>;

  const yourKey = yours ? norm(yours) : null;
  const chip = (active: boolean) =>
    `rounded-md border px-2.5 py-1 font-mono text-[11px] font-bold transition-colors ${active ? "border-ink" : "border-line hover:border-muted"}`;

  return (
    <div className="px-4 pb-3 sm:px-5">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by tier">
        <button type="button" className={chip(tier === null)} aria-pressed={tier === null} onClick={() => setTier(null)}>
          All <span className="text-muted">{fmt(answers.length)}</span>
        </button>
        {TIER_ORDER.filter((pts) => counts.get(pts)).map((pts) => (
          <button key={pts} type="button" className={chip(tier === pts)} aria-pressed={tier === pts} onClick={() => setTier(tier === pts ? null : pts)}>
            <span style={{ color: tierText(pts) }}>{tierInfo(pts).label}</span> <span className="text-muted">{fmt(counts.get(pts) ?? 0)}</span>
          </button>
        ))}
      </div>

      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search all answers…"
        aria-label="Search all answers"
        className="mt-2 w-full rounded-md border border-line bg-transparent px-3 py-2 font-mono text-sm outline-none focus:border-ink"
      />

      <ul className="mt-2 max-h-80 overflow-y-auto pr-1">
        {filtered.slice(0, shown).map(([name, pts, note]) => {
          const mine = yourKey !== null && norm(name) === yourKey;
          return (
            <li key={name} className="flex items-start justify-between gap-3 border-b border-line py-1.5 last:border-b-0">
              <div className="min-w-0">
                <p className={`break-words text-sm leading-snug ${mine ? "font-extrabold" : "font-semibold"}`}>
                  {prettyName(name)}
                  {mine && <span className="ml-1.5 font-mono text-[10px] font-bold uppercase text-muted">your answer</span>}
                </p>
                {note && <p className="mt-0.5 text-xs leading-snug text-muted">{note}</p>}
              </div>
              <span className="shrink-0 font-mono text-xs font-bold" style={{ color: tierText(pts) }}>
                +{pts}
              </span>
            </li>
          );
        })}
        {filtered.length === 0 && <li className="py-2 text-xs text-muted">No answers match.</li>}
      </ul>
      {filtered.length > shown && (
        <button type="button" className="mt-1 font-mono text-[11px] font-bold uppercase tracking-widest text-muted hover:text-ink" onClick={() => setShown((n) => n + PAGE * 2)}>
          Show more ({fmt(filtered.length - shown)} left)
        </button>
      )}
      <MissingAnswer key={promptId} runId={runId} promptId={promptId} draft={filtered.length === 0 ? query : ""} />
    </div>
  );
}

/** "Missing an answer?": a player reports an answer the list doesn't have (saved in the missing_answers table). */
function MissingAnswer({ runId, promptId, draft }: { runId: string; promptId: string; draft: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [state, setState] = useState<{ kind: "idle" | "sending" } | { kind: "done" | "listed" | "error"; message: string }>({ kind: "idle" });

  const start = () => {
    setText(draft.trim());
    setState({ kind: "idle" });
    setOpen(true);
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const answer = text.trim();
    if (!answer || state.kind === "sending") return;
    setState({ kind: "sending" });
    try {
      const res = await fetch("/api/missing", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ run: runId, promptId, answer }),
      });
      const data = (await res.json().catch(() => ({}))) as { status?: string; name?: string; error?: string };
      if (data.status === "listed") setState({ kind: "listed", message: `Already on the list as ${data.name}.` });
      else if (data.status === "reported") {
        setState({ kind: "done", message: "Thanks! We'll take a look." });
        setText("");
        setOpen(false);
      } else setState({ kind: "error", message: data.error ?? "Couldn't send that. Try again later." });
    } catch {
      setState({ kind: "error", message: "Couldn't send that. Try again later." });
    }
  };

  const note = state.kind === "done" || state.kind === "listed" || state.kind === "error" ? state.message : null;

  if (!open)
    return (
      <div className="mt-2">
        {/* Light gold so it stands out on the card; darkened toward the ink colour on the light day theme. */}
        <button
          type="button"
          className="font-mono text-[11px] font-bold uppercase tracking-widest hover:underline"
          style={{ color: "color-mix(in srgb, var(--gold) 80%, var(--ink))" }}
          onClick={start}
        >
          Missing an answer?
        </button>
        {note && <p className="mt-1 text-xs text-muted" role="status">{note}</p>}
      </div>
    );

  return (
    <form className="mt-2" onSubmit={send}>
      <div className="flex items-center gap-1.5">
        <input
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={80}
          placeholder="What's missing?"
          aria-label="Missing answer"
          className="min-w-0 flex-1 rounded border border-line bg-transparent px-2 py-1 font-mono text-xs outline-none focus:border-ink"
        />
        <button type="submit" className="rounded border border-ink px-2.5 py-1 font-mono text-[11px] font-bold uppercase hover:opacity-70 disabled:opacity-40" disabled={!text.trim() || state.kind === "sending"}>
          {state.kind === "sending" ? "Sending…" : "Send"}
        </button>
        <button type="button" className="px-1 font-mono text-[10px] font-bold uppercase text-muted hover:text-ink" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
      {note && <p className="mt-1 text-xs text-muted" role="status">{note}</p>}
    </form>
  );
}
