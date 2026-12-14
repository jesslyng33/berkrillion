/** Read-only views of every prompt's tier buckets, for the private /admin/tiers page. */
import { buildBank, TIER_POINTS, type Bank, type TierName } from "@/data/bank";
import { addDays, LAUNCH_DATE } from "@/lib/daily/calendar";
import { promptsForDate } from "@/lib/daily/schedule";
import { CONTENT_CATEGORIES, type ContentFiles } from "@/lib/content/types";

export interface AdminAnswer {
  name: string;
  tier: TierName;
  note?: string;
  aliases?: string[];
  source?: string;
  locked?: boolean;
}

/** Rarest first: the order the page shows buckets in. */
export const TIER_ORDER: readonly TierName[] = ["One in a Krillion", "Deep Cut", "Rare", "Schooler", "Too Clever", "Plankton"];

/** What the admin views read: the full bank plus the upcoming answers as written (with tiers, sources, locks). */
export interface AdminData {
  bank: Bank;
  answers: Readonly<Record<string, AdminAnswer[]>>;
}

export function adminData(files: ContentFiles): AdminData {
  const answers = Object.assign({}, ...CONTENT_CATEGORIES.map((c) => files.answers.upcoming[c])) as Record<string, AdminAnswer[]>;
  return { bank: buildBank(files), answers };
}

export type TierCounts = Record<TierName, number>;

export function tierCounts(answers: readonly AdminAnswer[]): TierCounts {
  const zero = Object.fromEntries(TIER_ORDER.map((t) => [t, 0])) as TierCounts;
  return answers.reduce<TierCounts>((acc, a) => (a.tier in acc ? { ...acc, [a.tier]: acc[a.tier] + 1 } : acc), zero);
}

/** Answers grouped by tier, rarest first; within a tier, the file's order (the evidence order). */
export function groupByTier(answers: readonly AdminAnswer[]): { tier: TierName; points: number; answers: AdminAnswer[] }[] {
  return TIER_ORDER.map((tier) => ({ tier, points: TIER_POINTS[tier], answers: answers.filter((a) => a.tier === tier) }));
}

export interface PromptRow {
  id: string;
  text: string;
  category: string;
  /** Day numbers (1-based) this prompt is asked on within the horizon. */
  days: number[];
  total: number;
  counts: TierCounts;
}

/** Every upcoming prompt with the days it runs on (first `horizon` days), sorted by first day. */
export function promptRows(data: AdminData, horizon = 30): PromptRow[] {
  const days = new Map<string, number[]>();
  for (let n = 1; n <= horizon; n++) {
    for (const p of promptsForDate(data.bank, addDays(LAUNCH_DATE, n - 1))) days.set(p.id, [...(days.get(p.id) ?? []), n]);
  }
  const first = (r: PromptRow) => r.days[0] ?? Number.POSITIVE_INFINITY;
  return data.bank.upcomingPrompts.map((p) => {
    const answers = data.answers[p.id] ?? [];
    return { id: p.id, text: p.text, category: p.category, days: days.get(p.id) ?? [], total: answers.length, counts: tierCounts(answers) };
  }).sort((a, b) => first(a) - first(b) || a.category.localeCompare(b.category));
}

export interface DayGroup {
  day: number;
  date: string;
  prompts: PromptRow[];
}

/** Days 1..horizon, each with its prompts in the order that day asks them, plus prompts not scheduled in that time. */
export function dayGroups(data: AdminData, horizon = 30): { days: DayGroup[]; unscheduled: PromptRow[] } {
  const rows = new Map(promptRows(data, horizon).map((r) => [r.id, r]));
  const days = Array.from({ length: horizon }, (_, i) => {
    const date = addDays(LAUNCH_DATE, i);
    const prompts = promptsForDate(data.bank, date).flatMap((p) => rows.get(p.id) ?? []);
    return { day: i + 1, date, prompts };
  });
  return { days, unscheduled: [...rows.values()].filter((r) => r.days.length === 0) };
}

export function answersFor(data: AdminData, id: string): AdminAnswer[] | null {
  return Object.hasOwn(data.answers, id) ? data.answers[id] : null;
}
