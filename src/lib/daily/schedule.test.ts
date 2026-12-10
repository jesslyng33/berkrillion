import { describe, expect, it } from "vitest";
import { PLAYED_DAYS, QUEUE_PROMPTS, UPCOMING_PROMPTS } from "@/data/bank";
import { LAUNCH_DATE, ROUNDS_PER_DAY, addDays } from "./calendar";
import { planDay, promptsForDate, type ScheduleInput } from "./schedule";

const ids = (n: number, prefix = "p") => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`);
const day = (n: number) => addDays(LAUNCH_DATE, n - 1);

describe("planDay", () => {
  const queue = ids(20);
  const fresh: ScheduleInput = { played: [], queue, replay: queue };

  it("walks the queue in order, seven a day", () => {
    expect(planDay(day(1), fresh)).toEqual(ids(7));
    expect(planDay(day(2), fresh)).toEqual(queue.slice(7, 14));
  });

  it("asks nothing before launch", () => {
    expect(planDay(addDays(LAUNCH_DATE, -1), fresh)).toEqual([]);
  });

  it("returns a recorded day exactly as it went out", () => {
    const input: ScheduleInput = { played: [{ date: LAUNCH_DATE, ids: ["x", "y"] }], queue, replay: queue };
    expect(planDay(LAUNCH_DATE, input)).toEqual(["x", "y"]);
    expect(planDay(day(2), input)).toEqual(ids(7));
  });

  it("does not change any day when a day is archived", () => {
    const archived: ScheduleInput = {
      played: [{ date: day(1), ids: queue.slice(0, 7) }],
      queue: queue.slice(7),
      replay: queue,
    };
    for (let n = 1; n <= 10; n++) expect(planDay(day(n), archived)).toEqual(planDay(day(n), fresh));
  });

  it("tops up a short day by replaying the bank, without repeats inside the day", () => {
    const third = planDay(day(3), fresh);
    expect(third.slice(0, 6)).toEqual(queue.slice(14, 20));
    expect(third).toHaveLength(ROUNDS_PER_DAY);
    expect(new Set(third).size).toBe(ROUNDS_PER_DAY);
  });
});

describe("the real prompt bank", () => {
  it("asks every playable upcoming prompt exactly once, in written order", () => {
    const days = Math.ceil(QUEUE_PROMPTS.length / ROUNDS_PER_DAY);
    const asked = Array.from({ length: days }, (_, i) => promptsForDate(day(PLAYED_DAYS.length + i + 1)).map((p) => p.id)).flat();
    expect(asked.slice(0, QUEUE_PROMPTS.length)).toEqual(QUEUE_PROMPTS.map((p) => p.id));
  });

  it("keeps the upcoming queue in the agreed category order", () => {
    const order = ["academic", "clubs", "people", "greek", "food", "location", "bayarea"];
    const cats = UPCOMING_PROMPTS.map((p) => order.indexOf(p.category));
    expect(cats.every((c, i) => c >= 0 && (i === 0 || c >= cats[i - 1]))).toBe(true);
  });

  it("is the same for every caller", () => {
    expect(promptsForDate(day(3))).toEqual(promptsForDate(day(3)));
  });
});
