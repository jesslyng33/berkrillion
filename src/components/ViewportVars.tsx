"use client";

import { useEffect } from "react";

/** The keyboard counts as open once it covers more than this many px of the screen. */
const KEYBOARD_MIN_PX = 120;

/**
 * Mirrors the visual viewport (the part of the page not covered by a phone's on-screen keyboard) into CSS:
 *   --vv-top  how far the visible area is scrolled down from the layout top (iOS pans when the keyboard opens)
 *   --kb      how much of the bottom the keyboard covers
 *   html.kb-open while the keyboard is up
 * Fixed UI uses these to stay in the visible area: see .vv-top, .vv-bottom and .prompt-float in globals.css.
 */
export default function ViewportVars() {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    const update = () => {
      const covered = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      root.style.setProperty("--vv-top", `${Math.max(0, vv.offsetTop)}px`);
      root.style.setProperty("--kb", `${covered}px`);
      root.classList.toggle("kb-open", covered > KEYBOARD_MIN_PX);
    };
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
      root.classList.remove("kb-open");
    };
  }, []);
  return null;
}
