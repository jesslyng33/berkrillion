"use client";

import { useEffect, useState } from "react";
import { SCENE_ART_DIR } from "./art";
import { PROMO_LINES, PROMO_TEXT } from "@/lib/promo";

/*
 * The duffl blimp: flies right to left across the whole sky on the home screen, passing behind the Campanile
 * (the scene draws the tower after it), then comes round again from the right. It tows a two-line banner with the
 * current giveaway message (src/lib/promo.ts), sized to be readable rather than in proportion to the small blimp.
 * Pure CSS animation (transform only). Two nested elements so their transforms never overwrite each other:
 *   travel (right → left, linear, loops) → bob (up/down + slight tilt).
 */

/** One crossing of the screen, in seconds. */
export const BLIMP_CROSSING_S = 60;
/** How far into a crossing the blimp is when the page loads, in seconds, so it's already in view. */
const BLIMP_START_S = 14;
/** Gentle bob, in seconds each way. */
const BLIMP_BOB_S = 5;
/** Banner flutter, in seconds each way. */
const BANNER_FLUTTER_S = 0.9;
/** Banner font size: grows with the blimp, never below the floor. */
const BANNER_FONT = "max(11px, calc(var(--bw) * 0.14))";

/** Fallback height of the blimp's top edge, as % of the screen height, if the title and banner can't be measured. */
const BLIMP_TOP_PCT = 30;
/** Gap kept between the bottom of the title/banner and the top of the blimp, in px (covers the bob too). */
const BLIMP_CLEARANCE_PX = 30;
/** What the blimp flies just below: the home title and the scrolling banner under it. */
const BLIMP_AVOID_SELECTOR = "header h1, .ticker";
/** Blimp width: a share of the screen width, kept between a min and max in px. */
const BLIMP_WIDTH = "clamp(72px, 6.4vw, 128px)";
/** Where it sits when motion is reduced, as % of the screen width (open sky right of the tower). */
const BLIMP_STILL_VW = 66;

const NIGHT_FILTER = "brightness(0.65) saturate(0.85)";

// Colours picked from the blimp art.
const BANNER_CLOTH = "#efe6d2";
const BANNER_EDGE = "#2b3245";
const BANNER_TEXT = "#ee6a2c";

// Sizes scale with the blimp width (--bw); the banner text has a floor so it stays readable on phones.
const CSS = `
.blimp { position: absolute; left: 0; --bw: ${BLIMP_WIDTH}; }
.blimp-travel {
  width: max-content;
  animation: blimp-travel ${BLIMP_CROSSING_S}s linear infinite;
  animation-delay: -${BLIMP_START_S}s;
}
.blimp-bob { display: flex; align-items: flex-start; animation: blimp-bob ${BLIMP_BOB_S}s ease-in-out infinite alternate; }
.blimp-bob img { display: block; width: var(--bw); height: auto; flex: none; }
/* Rope from the tail fin (about 44% down the art) to the banner. */
.blimp-tow { display: flex; align-items: center; margin-top: calc(var(--bw) * 0.429 * 0.44 - var(--bw) * 0.13); }
.blimp-rope { width: calc(var(--bw) * 0.16); height: max(1.5px, calc(var(--bw) * 0.018)); background: ${BANNER_EDGE}; flex: none; }
.blimp-banner {
  flex: none;
  padding: 0.35em 0.7em;
  display: flex; flex-direction: column; align-items: flex-start; gap: 0.15em;
  background: ${BANNER_CLOTH};
  border: max(1.5px, calc(var(--bw) * 0.02)) solid ${BANNER_EDGE};
  color: ${BANNER_TEXT};
  font-family: var(--font-mono, ui-monospace, monospace);
  font-weight: 800;
  font-size: ${BANNER_FONT};
  line-height: 1.2;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  white-space: nowrap;
  transform-origin: left center;
  animation: blimp-flutter ${BANNER_FLUTTER_S}s ease-in-out infinite alternate;
}

/* From just off the right edge to fully off the left edge (-100% is the blimp plus its banner), then again. */
@keyframes blimp-travel {
  from { transform: translateX(100vw); }
  to { transform: translateX(-100%); }
}
@keyframes blimp-bob {
  from { transform: translateY(-2.5px) rotate(-0.4deg); }
  to { transform: translateY(2.5px) rotate(0.4deg); }
}
@keyframes blimp-flutter {
  from { transform: skewY(-1.5deg); }
  to { transform: skewY(1.5deg); }
}
@media (prefers-reduced-motion: reduce) {
  .blimp-travel { animation: none; transform: translateX(${BLIMP_STILL_VW}vw); }
  .blimp-bob, .blimp-banner { animation: none; }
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
  // Only the filter and top change after mount; nothing remounts, so the flight never restarts.
  return (
    <div className="blimp" style={{ top: top ?? `${BLIMP_TOP_PCT}%`, filter: night ? NIGHT_FILTER : undefined }}>
      <style>{CSS}</style>
      <div className="blimp-travel">
        <div className="blimp-bob">
          <img src={`${SCENE_ART_DIR}/blimp-day-left.png`} alt="duffl blimp" draggable={false} />
          <div className="blimp-tow">
            <div className="blimp-rope" />
            <div className="blimp-banner" aria-label={PROMO_TEXT}>
              {PROMO_LINES.map((line) => (
                <span key={line} aria-hidden>
                  {line}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
