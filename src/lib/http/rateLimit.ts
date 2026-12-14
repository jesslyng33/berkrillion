/**
 * A small per-visitor rate limit: at most `perMinute` calls per key in any 60s window.
 * Per server instance, so it's a guard against a script hammering one instance, not a hard global cap.
 */
const WINDOW_MS = 60_000;
const MAX_KEYS = 5000;

export function createRateLimiter(perMinute: number): (key: string) => boolean {
  const hits = new Map<string, number[]>();
  return (key) => {
    const now = Date.now();
    const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
    if (recent.length >= perMinute) {
      hits.set(key, recent);
      return false;
    }
    hits.set(key, [...recent, now]);
    if (hits.size > MAX_KEYS) hits.clear();
    return true;
  };
}

/** The caller's IP as Vercel passes it, or "local". */
export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}
