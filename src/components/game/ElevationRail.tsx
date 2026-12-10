"use client";

import { motion } from "framer-motion";
import { FEET_PER_POINT, TOWER_FT } from "@/lib/game/resolver";
import { fmt } from "@/components/ui";

export interface Landmark {
  ft: number;
  name: string;
  short: string;
  /** Height estimated from the number of stories, not a published figure. */
  approx?: boolean;
}

/** Heights up Sather Tower, matching the markers beside the tower in CampanileScene. */
export const LANDMARKS: Landmark[] = [
  { ft: 0, name: "Base of the Campanile", short: "Base" },
  { ft: 60, name: "As tall as Wheeler Hall", short: "Wheeler Hall", approx: true },
  { ft: 100, name: "As tall as Doe Library", short: "Doe Library", approx: true },
  { ft: 200, name: "Campanile observation deck", short: "Observation deck" },
  { ft: 285, name: "As tall as Stanford's Hoover Tower", short: "Hoover Tower" },
  { ft: TOWER_FT, name: "Top of the Campanile", short: "Top of Campanile" },
];

const TOP_FT = 320;
const H = 620;
const Y0 = 590;
const Y1 = 34;
const yFor = (ft: number) => Y0 - (Math.min(ft, TOP_FT) / TOP_FT) * (Y0 - Y1);

export function reachedLandmark(feet: number): Landmark {
  return [...LANDMARKS].reverse().find((l) => feet >= l.ft) ?? LANDMARKS[0];
}

/** Decorative contour bands behind the rail. */
const CONTOURS = [560, 520, 486, 450, 420, 388, 352, 322, 296, 262, 236, 204, 178, 150, 118, 92, 64];

function contourPath(y: number, i: number): string {
  const a = 7 + (i % 4) * 3;
  const b = 5 + ((i * 7) % 5) * 2;
  return `M0 ${y} C 30 ${y - a}, 55 ${y + b}, 92 ${y - b} S 150 ${y + a}, 176 ${y - a / 2} S 215 ${y + b}, 240 ${y - 2}`;
}

/** Desktop: vertical rail up Sather Tower, base to top. */
export function ElevationRail({ feet, label }: { feet: number; label: string }) {
  const y = yFor(feet);
  const railX = 52;
  return (
    <aside className="card sticky top-4 hidden w-[250px] shrink-0 self-start overflow-hidden lg:block" aria-label="Elevation climbed">
      <div className="flex items-baseline justify-between border-b-2 border-ink px-3 py-2">
        <span className="text-[11px] font-extrabold uppercase tracking-widest text-muted">{label}</span>
        <span className="font-mono text-lg font-bold">
          {fmt(feet)}
          <span className="text-xs font-semibold text-muted"> ft</span>
        </span>
      </div>
      <svg viewBox={`0 0 240 ${H}`} className="block w-full" style={{ height: "min(600px, calc(100dvh - 290px))" }} role="img" aria-label={`${fmt(feet)} feet climbed. At or above ${reachedLandmark(feet).name}.`}>
        {CONTOURS.map((cy, i) => (
          <path key={cy} d={contourPath(cy, i)} fill="none" stroke="var(--moss)" strokeWidth={i % 4 === 0 ? 1.4 : 0.8} opacity={i % 4 === 0 ? 0.4 : 0.22} />
        ))}
        {/* route line, transit-map style */}
        <line x1={railX} y1={Y1 - 14} x2={railX} y2={Y0} stroke="var(--line)" strokeWidth="9" strokeLinecap="round" />
        <motion.line
          x1={railX}
          x2={railX}
          y1={Y0}
          stroke="var(--gold)"
          strokeWidth="9"
          strokeLinecap="round"
          initial={false}
          animate={{ y2: y }}
          transition={{ type: "spring", stiffness: 90, damping: 16 }}
        />
        <line x1={railX} y1={Y1 - 14} x2={railX} y2={Y0} stroke="var(--ink)" strokeWidth="1.2" strokeDasharray="1 5" opacity="0.5" />

        {LANDMARKS.map((l) => {
          const ly = yFor(l.ft);
          const hit = feet >= l.ft;
          return (
            <g key={l.ft}>
              <circle cx={railX} cy={ly} r="7" fill={hit ? "var(--gold)" : "var(--surface)"} stroke="var(--ink)" strokeWidth="2.2" />
              <text x={railX - 14} y={ly + 3.5} textAnchor="end" fontSize="9.5" fontFamily="var(--font-mono)" fontWeight="700" fill="var(--muted)">
                {l.approx ? "~" : ""}
                {fmt(l.ft)}
              </text>
              <text
                x={railX + 15}
                y={l.ft === 285 ? ly + 8 : l.ft === TOWER_FT ? ly - 2 : ly + 3.5}
                fontSize="11"
                fontWeight={hit ? 800 : 600}
                fill={hit ? "var(--ink)" : "var(--muted)"}
              >
                {l.short}
              </text>
            </g>
          );
        })}

        {/* Sather Tower, drawn to scale along the rail */}
        <g fill="var(--surface)" stroke="var(--ink)" strokeWidth="1.6" strokeLinejoin="round" opacity="0.9">
          <path d={`M188 ${yFor(0)}V${yFor(250)}h16V${yFor(0)}z`} />
          <path d={`M186 ${yFor(250)}h20l-10 ${yFor(TOWER_FT) - yFor(250)}z`} />
          <path d={`M192 ${yFor(215)}v14M196 ${yFor(215)}v14M200 ${yFor(215)}v14`} strokeWidth="1.1" fill="none" />
          <circle cx="196" cy={yFor(195)} r="3" fill="var(--gold)" />
        </g>

        {/* the climber */}
        <motion.g initial={false} animate={{ y }} transition={{ type: "spring", stiffness: 90, damping: 14 }}>
          <circle cx={railX} cy="0" r="12" fill="var(--crimson)" stroke="var(--ink)" strokeWidth="2.5" />
          <path d={`M${railX - 5} 3l5-8 5 8z`} fill="#fff" />
        </motion.g>
      </svg>
      <p className="border-t-2 border-ink px-3 py-2 text-[11px] font-semibold leading-snug text-muted">
        1 point = {FEET_PER_POINT} ft up the Campanile. About {Math.round(TOWER_FT / FEET_PER_POINT)} points reaches the top ({TOWER_FT} ft).
      </p>
    </aside>
  );
}

/** Mobile: compact milestone bar. */
export function ElevationBar({ feet }: { feet: number }) {
  const next = LANDMARKS.find((l) => l.ft > feet);
  const here = reachedLandmark(feet);
  const pct = Math.min(100, (feet / LANDMARKS[LANDMARKS.length - 1].ft) * 100);
  return (
    <div className="lg:hidden" aria-label={`${fmt(feet)} feet climbed`}>
      <div className="mb-1 flex items-baseline justify-between gap-2 text-[11px] font-bold">
        <span className="truncate">
          <span className="font-mono text-sm">{fmt(feet)} ft</span>
          <span className="text-muted"> · {here.short}</span>
        </span>
        <span className="shrink-0 text-muted">
          {next ? `next: ${next.short} ${fmt(next.ft)}` : "at the top 🔔"}
        </span>
      </div>
      <div className="relative h-3 rounded-full border-2 border-ink bg-surface">
        <motion.div
          className="absolute inset-y-0 left-0 rounded-full bg-gold"
          initial={false}
          animate={{ width: `${pct}%` }}
          transition={{ type: "spring", stiffness: 110, damping: 18 }}
        />
        {LANDMARKS.slice(1, -1).map((l) => (
          <span
            key={l.ft}
            className="absolute top-0 h-full w-0.5 bg-ink/50"
            style={{ left: `${(l.ft / LANDMARKS[LANDMARKS.length - 1].ft) * 100}%` }}
          />
        ))}
      </div>
    </div>
  );
}
