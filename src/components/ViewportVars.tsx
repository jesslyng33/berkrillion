"use client";

import { useEffect } from "react";

/** The keyboard counts as open once it covers more than this many px of the screen. */
const KEYBOARD_MIN_PX = 120;

/**
 * Mirrors the visual viewport (the part of the page not covered by a phone's on-screen keyboard) into CSS:
 *   --vv-top     top edge of the visible area, from the layout top (iOS pans the page when the keyboard opens)
 *   --kb         how much of the layout viewport's bottom the keyboard covers
 *   html.kb-open while the keyboard is up
 * Fixed UI uses these to stay in the visible area: see .vv-top, .vv-bottom and .prompt-float in globals.css.
 */
export default function ViewportVars() {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        // Measured against the layout viewport (documentElement.clientHeight), which is what position: fixed uses.
        // Not window.innerHeight: on iOS it can already exclude the keyboard, which pushed the answer box off the top.
        const top = Math.max(0, vv.offsetTop);
        const layoutHeight = document.documentElement.clientHeight;
        const covered = Math.max(0, layoutHeight - (top + vv.height));
        root.style.setProperty("--vv-top", `${top}px`);
        root.style.setProperty("--kb", `${covered}px`);
        root.classList.toggle("kb-open", covered > KEYBOARD_MIN_PX);
      });
    };
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    window.addEventListener("scroll", update, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
      window.removeEventListener("scroll", update);
      root.classList.remove("kb-open");
    };
  }, []);
  return null;
}
