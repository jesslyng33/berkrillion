/** Where a score stands among that day's ranked players ("better than 18%"). Pure, so the server and tests share it. */

/** Below this many players a percentile means nothing, so none is shown. */
export const MIN_BOARD = 5;

export interface Standing {
  /** Percent of other players this score beats (ties count half). */
  betterThan: number;
  /** "Top X%": 1–100. */
  topPct: number;
  /** Players on that day's board. */
  total: number;
}

export interface BoardCounts {
  /** Players with a lower score. */
  below: number;
  /** Players with the same score (including you, if you're on the board). */
  equal: number;
  /** Players on the board. */
  total: number;
  /** False for a replay: the score is compared as if it were added to the board. Default true. */
  includesYou?: boolean;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function standingFrom({ below, equal, total, includesYou = true }: BoardCounts): Standing | null {
  if (total < MIN_BOARD) return null;
  const pool = includesYou ? total : total + 1;
  const othersTied = Math.max(0, includesYou ? equal - 1 : equal);
  const share = clamp((below + othersTied / 2) / pool, 0, 1);
  const betterThan = Math.round(share * 100);
  return { betterThan, topPct: clamp(100 - betterThan, 1, 100), total };
}
