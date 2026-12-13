"use client";

import { useEffect } from "react";
import { VIEWPORT_CHANGE } from "@/lib/viewportLayout";

/** The keyboard counts as open once it covers more than this many px of the screen. */
const KEYBOARD_MIN_PX = 120;
/** Below this much visible height (a phone with its keyboard up), the climb screen switches to its compact layout. */
const COMPACT_MAX_PX = 540;
/** Below this (a phone on its side with the keyboard up), it drops everything but the prompt and the answer box. */
const TINY_MAX_PX = 270;

/**
 * Mirrors the visual viewport (the part of the page not covered by a phone's on-screen keyboard) into CSS:
 *   --vv-top     top edge of the visible area, from the layout top (iOS pans the page when the keyboard opens)
 *   --kb         how much of the layout viewport's bottom the keyboard covers (0 when it's closed)
 *   --vv-height  height of the visible area
 *   html.kb-open while the keyboard is up
 *   html.vv-compact / html.vv-tiny while the visible area is short (keyboard up, or just a short window)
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
        // Pinch zoom also shrinks the visual viewport: that's not a keyboard, so leave the layout alone.
        const zoomed = vv.scale > 1.01;
        const top = zoomed ? 0 : Math.max(0, vv.offsetTop);
        const layoutHeight = document.documentElement.clientHeight;
        const gap = zoomed ? 0 : Math.max(0, layoutHeight - (top + vv.height));
        // A few dozen px is the URL bar settling, not a keyboard.
        const keyboard = gap > KEYBOARD_MIN_PX;
        root.style.setProperty("--vv-top", `${top}px`);
        root.style.setProperty("--kb", `${keyboard ? gap : 0}px`);
        root.style.setProperty("--vv-height", `${zoomed ? layoutHeight : vv.height}px`);
        root.classList.toggle("kb-open", keyboard);
        const visible = zoomed ? layoutHeight : vv.height;
        root.classList.toggle("vv-compact", visible < COMPACT_MAX_PX);
        root.classList.toggle("vv-tiny", visible < TINY_MAX_PX);
        window.dispatchEvent(new Event(VIEWPORT_CHANGE));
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
      root.classList.remove("kb-open", "vv-compact", "vv-tiny");
      for (const v of ["--vv-top", "--kb", "--vv-height"]) root.style.removeProperty(v);
    };
  }, []);
  return null;
}
