"use client";

import { useEffect, useState } from "react";
import { SCENE_ART_DIR } from "./art";

/*
 * The duffl blimp: drifts back and forth in the open sky to the right of the Campanile on the home screen.
 * Pure CSS animation (transform and opacity only). Three nested elements so their transforms never overwrite each other:
 *   travel (left/right) → bob (up/down + slight tilt) → turn (scaleX 1 → 0 → 1, image swap at 0).
 * Travel, turn and the image swap share one cycle length, so they can't drift out of sync.
 */

/** One-way trip, in seconds (eases in and out, so it slows before turning). */
export const BLIMP_TRIP_S = 30;
/** Turnaround at each end, in seconds, while stopped. */
export const BLIMP_TURN_S = 1.2;
/** Gentle bob, in seconds each way. */
const BLIMP_BOB_S = 5;
/** Fallback height of the blimp's top edge, as % of the screen height, if the title and banner can't be measured. */
const BLIMP_TOP_PCT = 30;
/** Gap kept between the bottom of the title/banner and the top of the blimp, in px (covers the bob too). */
const BLIMP_CLEARANCE_PX = 30;
/** What the blimp flies just below: the home title and the scrolling banner under it. */
const BLIMP_AVOID_SELECTOR = "header h1, .ticker";
/** Width, as % of the screen width, capped in px. */
const BLIMP_WIDTH_VW = 6.4;
const BLIMP_MAX_WIDTH_PX = 128;
/** Where its left edge travels between, as % of the screen width. */
export const BLIMP_LEFT_MIN_VW = 62;
const BLIMP_LEFT_MAX_VW = 82;

const NIGHT_FILTER = "brightness(0.65) saturate(0.85)";

/** True when the blimp's nearest point stays clear of the tower's right edge (plus a margin), so it can be shown. */
export function blimpFits(viewportW: number, towerW: number, marginPx = 16): boolean {
  return (viewportW * BLIMP_LEFT_MIN_VW) / 100 >= viewportW / 2 + towerW / 2 + marginPx;
}

// Cycle: fly left (trip) → turn → fly right (trip) → turn. Keyframe percentages come from the constants above.
const CYCLE_S = 2 * (BLIMP_TRIP_S + BLIMP_TURN_S);
const pct = (s: number) => `${((s / CYCLE_S) * 100).toFixed(3)}%`;
const AT_TOWER = pct(BLIMP_TRIP_S); // arrives at the tower end
const TURNED_1 = pct(BLIMP_TRIP_S + BLIMP_TURN_S); // done turning, starts flying right
const AT_EDGE = pct(2 * BLIMP_TRIP_S + BLIMP_TURN_S); // arrives at the screen-edge end
const SWAP_1 = pct(BLIMP_TRIP_S + BLIMP_TURN_S / 2); // edge-on at the tower end: swap to right-facing
const SWAP_2 = pct(2 * BLIMP_TRIP_S + 1.5 * BLIMP_TURN_S); // edge-on at the screen end: swap to left-facing
const TRAVEL_VW = BLIMP_LEFT_MAX_VW - BLIMP_LEFT_MIN_VW;

const CSS = `
.blimp { position: absolute; left: ${BLIMP_LEFT_MIN_VW}vw; width: min(${BLIMP_WIDTH_VW}vw, ${BLIMP_MAX_WIDTH_PX}px); }
.blimp-travel { animation: blimp-travel ${CYCLE_S}s infinite; }
.blimp-bob { animation: blimp-bob ${BLIMP_BOB_S}s ease-in-out infinite alternate; }
.blimp-turn { position: relative; animation: blimp-turn ${CYCLE_S}s linear infinite; }
.blimp-turn img { display: block; width: 100%; height: auto; }
.blimp-turn .blimp-right { position: absolute; inset: 0; opacity: 0; }
.blimp-left { animation: blimp-left ${CYCLE_S}s step-end infinite; }
.blimp-right { animation: blimp-right ${CYCLE_S}s step-end infinite; }

/* Starts at the screen-edge end, facing left. Each leg eases in and out; it holds still while turning. */
@keyframes blimp-travel {
  0% { transform: translateX(${TRAVEL_VW}vw); animation-timing-function: ease-in-out; }
  ${AT_TOWER} { transform: translateX(0); }
  ${TURNED_1} { transform: translateX(0); animation-timing-function: ease-in-out; }
  ${AT_EDGE} { transform: translateX(${TRAVEL_VW}vw); }
  100% { transform: translateX(${TRAVEL_VW}vw); }
}
/* Narrow to nothing and widen back at each end. Never negative, so the logo is never mirrored. */
@keyframes blimp-turn {
  0%, ${AT_TOWER} { transform: scaleX(1); }
  ${SWAP_1} { transform: scaleX(0); }
  ${TURNED_1}, ${AT_EDGE} { transform: scaleX(1); }
  ${SWAP_2} { transform: scaleX(0); }
  100% { transform: scaleX(1); }
}
/* Which way it faces, switched while it's edge-on (scaleX 0), so the swap is never seen. */
@keyframes blimp-left { 0% { opacity: 1; } ${SWAP_1} { opacity: 0; } ${SWAP_2} { opacity: 1; } }
@keyframes blimp-right { 0% { opacity: 0; } ${SWAP_1} { opacity: 1; } ${SWAP_2} { opacity: 0; } }
@keyframes blimp-bob {
  from { transform: translateY(-2.5px) rotate(-0.4deg); }
  to { transform: translateY(2.5px) rotate(0.4deg); }
}
@media (prefers-reduced-motion: reduce) {
  .blimp-travel, .blimp-bob, .blimp-turn, .blimp-left, .blimp-right { animation: none; }
}
`;

/** As high as possible: just below the lowest of the title and banner. Re-measured on resize; null until measured. */
function useTopBelowTitle(): number | null {
  const [top, setTop] = useState<number | null>(null);
  useEffect(() => {
    const measure = () => {
      const els = [...document.querySelectorAll(BLIMP_AVOID_SELECTOR)];
      setTop(els.length ? Math.max(...els.map((el) => el.getBoundingClientRect().bottom)) + BLIMP_CLEARANCE_PX : null);
    };
    measure();
    void document.fonts?.ready.then(measure); // the title's size depends on its web font
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  return top;
}

export default function Blimp({ night }: { night: boolean }) {
  const top = useTopBelowTitle();
  // Only the filter and top change after mount; nothing remounts, so the animation never restarts.
  return (
    <div className="blimp" style={{ top: top ?? `${BLIMP_TOP_PCT}%`, filter: night ? NIGHT_FILTER : undefined }}>
      <style>{CSS}</style>
      <div className="blimp-travel">
        <div className="blimp-bob">
          <div className="blimp-turn">
            {/* Both images load up front, so the first turn doesn't flicker. */}
            <img className="blimp-left" src={`${SCENE_ART_DIR}/blimp-day-left.png`} alt="duffl blimp" draggable={false} />
            <img className="blimp-right" src={`${SCENE_ART_DIR}/blimp-day-right.png`} alt="" draggable={false} />
          </div>
        </div>
      </div>
    </div>
  );
}
