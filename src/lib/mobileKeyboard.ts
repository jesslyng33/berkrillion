/**
 * Phones only open the on-screen keyboard when a text input is focused inside a tap. Starting a run mounts the answer
 * box a moment after the tap, too late. So the tap focuses a short-lived "primer" input first (keyboard opens), and the
 * answer box takes focus from it once it mounts: iOS and Android keep the keyboard up when focus moves input → input.
 */

const PRIMER_ID = "keyboard-primer";
/** If nothing takes focus from the primer by then (the run didn't start), drop it and the keyboard. */
const PRIMER_TTL_MS = 1500;

/** Touch-first device: same test as the CSS that hides keyboard hints (`(hover: none) and (pointer: coarse)`). */
export function isTouchDevice(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(hover: none) and (pointer: coarse)").matches;
}

export function primeKeyboard(): void {
  if (typeof document === "undefined" || !isTouchDevice()) return;
  document.getElementById(PRIMER_ID)?.remove();
  const el = document.createElement("input");
  el.id = PRIMER_ID;
  el.type = "text";
  el.tabIndex = -1;
  el.autocomplete = "off";
  // Briefly focused while the answer box mounts; labelled (not aria-hidden) because it does take focus.
  el.setAttribute("aria-label", "Answer");
  // 16px stops iOS zooming in; kept on screen (not display:none) so it can take focus.
  Object.assign(el.style, { position: "fixed", top: "0", left: "0", width: "1px", height: "1px", opacity: "0", fontSize: "16px", border: "0", padding: "0", pointerEvents: "none" });
  const cleanup = () => {
    window.clearTimeout(timer);
    el.remove();
  };
  // Once the answer box takes focus the primer has done its job.
  el.addEventListener("blur", cleanup, { once: true });
  const timer = window.setTimeout(() => {
    el.blur(); // closes the keyboard if no answer box took over
    cleanup();
  }, PRIMER_TTL_MS);
  document.body.appendChild(el);
  el.focus({ preventScroll: true });
}
