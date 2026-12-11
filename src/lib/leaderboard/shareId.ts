/** Short random ids for share links (/s/<id>). 36^8 ≈ 2.8 trillion, so collisions are not a concern. */

export const SHARE_ID_LENGTH = 8;
const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
const SHARE_ID_RE = /^[a-z0-9]{8}$/;

export function newShareId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(SHARE_ID_LENGTH));
  // 256 % 36 leaves a tiny bias toward the first few characters; irrelevant for unguessable-enough ids.
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

export function isShareId(value: unknown): value is string {
  return typeof value === "string" && SHARE_ID_RE.test(value);
}
