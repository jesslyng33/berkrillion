/**
 * The answer lists must never reach the browser: anything a "use client" file imports, directly or through other
 * files, is bundled into the page, where anyone can read it with Inspect. Guesses are checked on the server instead
 * (/api/guess). This walks the imports of every client file and fails if one can reach the answer bank.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(__dirname, "..");
const FORBIDDEN = [path.join(SRC, "data/bank.ts"), path.join(SRC, "data/answers") + path.sep];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return files(full);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

function resolve(from: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? path.join(SRC, spec.slice(2)) : spec.startsWith(".") ? path.resolve(path.dirname(from), spec) : null;
  if (!base) return null; // a package
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), path.join(base, "index.tsx")]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

/** Imports that end up in the bundle: `import type …` and `export type …` are erased, so they don't count. */
function runtimeImports(file: string): string[] {
  const code = readFileSync(file, "utf8");
  const specs = [...code.matchAll(/^\s*(?:import|export)\s+(?!type\s)(?:[^"';]*?\sfrom\s+)?["']([^"']+)["']/gm)].map((m) => m[1]);
  return specs.map((s) => resolve(file, s)).filter((f): f is string => !!f);
}

/** The chain of imports from `start` to a forbidden file, or null if there is none. */
function leak(start: string): string[] | null {
  const seen = new Set<string>();
  const walk = (file: string, chain: string[]): string[] | null => {
    if (FORBIDDEN.some((f) => file === f || file.startsWith(f))) return [...chain, file];
    if (seen.has(file) || !/\.(ts|tsx)$/.test(file)) return null;
    seen.add(file);
    for (const next of runtimeImports(file)) {
      const found = walk(next, [...chain, file]);
      if (found) return found;
    }
    return null;
  };
  return walk(start, []);
}

const clientFiles = files(SRC).filter((f) => /^\s*["']use client["']/.test(readFileSync(f, "utf8")));

describe("the answer lists stay on the server", () => {
  it("finds the client files", () => {
    expect(clientFiles.length).toBeGreaterThan(5);
  });
  it.each(clientFiles.map((f) => [path.relative(SRC, f)]))("%s can't reach the answer bank", (rel) => {
    const chain = leak(path.join(SRC, rel));
    expect(chain?.map((f) => path.relative(SRC, f)).join(" → ") ?? null).toBeNull();
  });
});
