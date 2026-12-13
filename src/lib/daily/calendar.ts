/** Pacific-time calendar helpers for the daily puzzle. Dates are "YYYY-MM-DD" keys. */

/** Day #1 of BERKRILLION, as a Pacific-time calendar date. */
export const LAUNCH_DATE = "2026-12-12";
export const ROUNDS_PER_DAY = 7;

/**
 * Today's puzzle date: YYYY-MM-DD for "now" in America/Los_Angeles, so the day flips at Pacific midnight.
 * Never earlier than LAUNCH_DATE: before launch, the site already shows Day 1, and Day 1 then runs through
 * launch day until the next Pacific midnight.
 */
export function pacificDateKey(d: Date = new Date()): string {
  const key = pacificCalendarKey(d);
  return key < LAUNCH_DATE ? LAUNCH_DATE : key;
}

/** YYYY-MM-DD for "now" in America/Los_Angeles: the real calendar date, before launch included. */
export function pacificCalendarKey(d: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** 0-23 hour of "now" in America/Los_Angeles. */
export function pacificHour(d: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", hour12: false }).formatToParts(d);
  return Number(parts.find((p) => p.type === "hour")?.value ?? "12") % 24;
}

/** Day until 5pm, sunset from 5pm-8pm, night the rest, Pacific time. */
export function pacificTimeOfDay(d: Date = new Date()): "day" | "sunset" | "night" {
  const h = pacificHour(d);
  if (h < 6 || h >= 20) return "night";
  if (h >= 17) return "sunset";
  return "day";
}

/** Seconds left until the next Pacific midnight (when the daily puzzle rolls over). */
export function secondsUntilNextPacificMidnight(d: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? "0");
  const h = get("hour") % 24;
  const elapsed = h * 3600 + get("minute") * 60 + get("second");
  return 86400 - elapsed;
}

const utcDays = (key: string): number => {
  const [y, m, d] = key.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
};

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return utcDays(to) - utcDays(from);
}

/** 1-based puzzle number for a date key. */
export function dayNumber(key: string): number {
  return daysBetween(LAUNCH_DATE, key) + 1;
}

export function addDays(key: string, delta: number): string {
  const d = new Date((utcDays(key) + delta) * 86400000);
  return d.toISOString().slice(0, 10);
}

export function isYesterday(prev: string, today: string): boolean {
  return daysBetween(prev, today) === 1;
}

export function weekdayOf(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function prettyDate(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}
