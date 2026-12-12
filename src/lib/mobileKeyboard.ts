/**
 * Phones only open the on-screen keyboard when a text input is focused inside a tap. Starting a run mounts the answer
 * box a moment after the tap, too late. So the tap focuses this hidden "primer" input first (keyboard opens), and the
 * answer box takes focus from it once it mounts: iOS and Android keep the keyboard up when focus moves input → input.
 */

const PRIMER_ID = "keyboard-primer";

export function primeKeyboard(): void {
  if (typeof document === "undefined") return;
  // Only touch devices need it; on desktop it would just steal focus for a frame.
  if (!window.matchMedia?.("(pointer: coarse)").matches) return;
  let el = document.getElementById(PRIMER_ID) as HTMLInputElement | null;
  if (!el) {
    el = document.createElement("input");
    el.id = PRIMER_ID;
    el.type = "text";
    el.setAttribute("aria-hidden", "true");
    el.tabIndex = -1;
    el.autocomplete = "off";
    // 16px stops iOS zooming in; kept on screen (not display:none) so it can take focus.
    Object.assign(el.style, { position: "fixed", top: "0", left: "0", width: "1px", height: "1px", opacity: "0", fontSize: "16px", border: "0", padding: "0", pointerEvents: "none" });
    document.body.appendChild(el);
  }
  el.focus({ preventScroll: true });
}
