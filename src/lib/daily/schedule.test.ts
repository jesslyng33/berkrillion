import { describe, expect, it } from "vitest";
import { PLAYED_DAYS, QUEUE_PROMPTS, UPCOMING_PROMPTS } from "@/data/bank";
import type { CategoryId } from "@/data/schema";
import { LAUNCH_DATE, ROUNDS_PER_DAY, addDays } from "./calendar";
import { DAILY_CATEGORY_ORDER, planDay, promptsForDate, scheduleInputFrom } from "./schedule";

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

describe("the real prompt bank", () => {
  it("asks one of each category per day, in the agreed order", () => {
    expect(DAILY_CATEGORY_ORDER).toHaveLength(ROUNDS_PER_DAY);
    for (let n = PLAYED_DAYS.length + 1; n <= PLAYED_DAYS.length + 25; n++) {
      expect(promptsForDate(day(n)).map((p) => p.category)).toEqual(DAILY_CATEGORY_ORDER);
    }
  });

  it("walks each category's prompts in written order", () => {
    const first = PLAYED_DAYS.length + 1;
    for (const category of DAILY_CATEGORY_ORDER) {
      const queue = QUEUE_PROMPTS.filter((p) => p.category === category).map((p) => p.id);
      const slot = DAILY_CATEGORY_ORDER.indexOf(category);
      const asked = queue.map((_, i) => promptsForDate(day(first + i))[slot].id);
      expect(asked).toEqual(queue);
    }
  });

  it("only has categories the daily knows how to place", () => {
    for (const p of UPCOMING_PROMPTS) expect(DAILY_CATEGORY_ORDER).toContain(p.category);
  });

  it("is the same for every caller", () => {
    expect(promptsForDate(day(3))).toEqual(promptsForDate(day(3)));
  });
});
