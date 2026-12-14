/**
 * The line under a scored answer: how many other players gave the same one that day.
 * Null when there's nothing to say (no match, or the count is unknown).
 */
export function sameAnswerText(others: number | null | undefined, matched: boolean): string | null {
  if (!matched || others === null || others === undefined || !Number.isFinite(others) || others < 0) return null;
  const n = Math.floor(others);
  if (n === 0) return "No one else has said this today. All yours.";
  if (n === 1) return "1 other player said this too";
  return `${n.toLocaleString("en-US")} other players said this too`;
}
