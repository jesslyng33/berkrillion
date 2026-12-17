import { describe, expect, it } from "vitest";
import type { CategoryId } from "@/data/schema";
import { LAUNCH_DATE, ROUNDS_PER_DAY, addDays } from "./calendar";
import { HAS_CONTENT, localBank } from "@/test/localBank";
import { DAILY_CATEGORY_ORDER, PINNED_CATEGORY_ORDERS, SHUFFLE_FROM, categoryOrderFor, planDay, promptsForDate as promptsFor, scheduleInputFrom } from "./schedule";

const promptsForDate = (date: string) => promptsFor(localBank(), date);

const day = (n: number) => addDays(LAUNCH_DATE, n - 1);
const refs = (category: CategoryId, n: number) => Array.from({ length: n }, (_, i) => ({ id: `${category}${i + 1}`, category }));
const ORDER: CategoryId[] = ["academic", "clubs", "greek"];

describe("planDay", () => {
  const queue = [...refs("academic", 3), ...refs("clubs", 3), ...refs("greek", 1)];
  const fresh = scheduleInputFrom([], [], queue);

  it("asks one prompt per category, in category order, nth prompt on day n", () => {
    expect(planDay(day(1), fresh, ORDER)).toEqual(["academic1", "clubs1", "greek1"]);
    expect(planDay(day(2), fresh, ORDER)).toEqual(["academic2", "clubs2", "greek1"]);
    expect(planDay(day(3), fresh, ORDER)).toEqual(["academic3", "clubs3", "greek1"]);
  });

  it("starts a category over from its first prompt when it runs out", () => {
    expect(planDay(day(4), fresh, ORDER)).toEqual(["academic1", "clubs1", "greek1"]);
  });

  it("asks nothing before launch", () => {
    expect(planDay(addDays(LAUNCH_DATE, -1), fresh, ORDER)).toEqual([]);
  });

  it("returns a recorded day exactly as it went out", () => {
    const input = scheduleInputFrom([{ date: LAUNCH_DATE, ids: ["x", "y"] }], [], queue);
    expect(planDay(LAUNCH_DATE, input, ORDER)).toEqual(["x", "y"]);
  });

  it("does not change any day when a day is archived", () => {
    const day1 = planDay(day(1), fresh, ORDER);
    const used = queue.filter((r) => day1.includes(r.id));
    const archived = scheduleInputFrom([{ date: day(1), ids: day1 }], used, queue.filter((r) => !day1.includes(r.id)));
    for (let n = 1; n <= 8; n++) expect(planDay(day(n), archived, ORDER)).toEqual(planDay(day(n), fresh, ORDER));
  });
});

describe("pinned category orders", () => {
  it("asks Dec 14 street first, then professor", () => {
    expect(categoryOrderFor("2026-12-14").slice(0, 2)).toEqual(["bayarea", "academic"]);
  });

  it("asks Dec 15 housing first", () => {
    expect(categoryOrderFor("2026-12-15")[0]).toBe("location");
  });

  it("asks Dec 16 content creators second", () => {
    expect(categoryOrderFor("2026-12-16")[1]).toBe("bayarea");
  });

  it("pins only full orders: every category exactly once", () => {
    for (const order of Object.values(PINNED_CATEGORY_ORDERS)) expect([...order].sort()).toEqual([...DAILY_CATEGORY_ORDER].sort());
  });

  it("leaves other dates shuffled", () => {
    expect(PINNED_CATEGORY_ORDERS["2026-12-18"]).toBeUndefined();
    expect(categoryOrderFor("2026-12-18")).not.toBe(PINNED_CATEGORY_ORDERS["2026-12-15"]);
  });

  it("asks dining hall food third and the Cal Olympian last on Dec 17", () => {
    expect(categoryOrderFor("2026-12-17")).toEqual(["academic", "location", "food", "greek", "bayarea", "clubs", "people"]);
  });
});

describe.skipIf(!HAS_CONTENT)("the real prompt bank", () => {
  it("asks one of each category per day: the agreed order before SHUFFLE_FROM, shuffled per date after", () => {
    expect(DAILY_CATEGORY_ORDER).toHaveLength(ROUNDS_PER_DAY);
    expect(promptsForDate(day(1)).map((p) => p.category)).toEqual(DAILY_CATEGORY_ORDER);
    for (let d = LAUNCH_DATE; d < SHUFFLE_FROM; d = addDays(d, 1)) expect(categoryOrderFor(d)).toEqual(DAILY_CATEGORY_ORDER);
    const orders = new Set<string>();
    for (let n = 2; n <= 26; n++) {
      const cats = promptsForDate(day(n)).map((p) => p.category);
      expect([...cats].sort()).toEqual([...DAILY_CATEGORY_ORDER].sort());
      expect(cats).toEqual(categoryOrderFor(day(n)));
      orders.add(cats.join(","));
    }
    expect(orders.size).toBeGreaterThan(10); // the order really changes from day to day
  });

  it("gives every player the same order for a date", () => {
    expect(categoryOrderFor(day(5))).toEqual(categoryOrderFor(day(5)));
  });

  it("walks each category's prompts in written order", () => {
    const first = localBank().playedDays.length + 1;
    for (const category of DAILY_CATEGORY_ORDER) {
      const queue = localBank().queuePrompts.filter((p) => p.category === category).map((p) => p.id);
      const asked = queue.map((_, i) => promptsForDate(day(first + i)).find((p) => p.category === category)!.id);
      expect(asked).toEqual(queue);
    }
  });

  it("only has categories the daily knows how to place", () => {
    for (const p of localBank().upcomingPrompts) expect(DAILY_CATEGORY_ORDER).toContain(p.category);
  });

  it("is the same for every caller", () => {
    expect(promptsForDate(day(3))).toEqual(promptsForDate(day(3)));
  });
});
