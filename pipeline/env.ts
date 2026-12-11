/**
 * Loads secrets for pipeline scripts (they run outside Next.js, which normally loads these).
 * Reads .env.local, then .env, from the repo root if present. Existing environment variables win.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

for (const name of [".env.local", ".env"]) {
  const file = path.join(ROOT, name);
  if (fs.existsSync(file)) process.loadEnvFile(file);
}
