/**
 * Measured layout for the climb screen. Its top bar, prompt card and answer dock are separate fixed layers, so
 * each one publishes its height and the prompt card takes exactly the room left between the other two
 * (see .prompt-float and .prompt-card in globals.css). That holds whatever a phone keyboard leaves visible.
 */
import { useCallback } from "react";

/** Fired on window whenever the visible area or a measured layer changes size. */
export const VIEWPORT_CHANGE = "vv-change";

/** Text never shrinks below this; past it the box scrolls instead. */
const MIN_FIT_PX = 12;

/** A ref that publishes its element's height as a CSS variable on <html>, so other fixed layers can leave room for it. */
export function useCssHeight(name: string): (el: HTMLElement | null) => (() => void) | undefined {
  return useCallback(
    (el: HTMLElement | null) => {
      if (!el) return;
      const root = document.documentElement;
      let last = -1;
      const publish = () => {
        const h = el.offsetHeight;
        if (h === last) return;
        last = h;
        root.style.setProperty(name, `${h}px`);
        window.dispatchEvent(new Event(VIEWPORT_CHANGE));
      };
      publish();
      const sizes = new ResizeObserver(publish);
      sizes.observe(el, { box: "border-box" });
      return () => {
        sizes.disconnect();
        root.style.removeProperty(name);
        window.dispatchEvent(new Event(VIEWPORT_CHANGE));
      };
    },
    [name],
  );
}

/**
 * A ref for a height-limited box: shrinks the text matching `selector` inside it, a pixel at a time, until the box
 * stops overflowing. Refits when the box, its content or the visible area changes.
 */
export function useFitText(selector: string): (el: HTMLElement | null) => (() => void) | undefined {
  return useCallback(
    (box: HTMLElement | null) => {
      if (!box) return;
      let live = true;
      const fit = () => {
        const text = box.querySelector<HTMLElement>(selector);
        if (!live || !text) return;
        text.style.fontSize = "";
        let size = parseFloat(getComputedStyle(text).fontSize);
        while (box.scrollHeight > box.clientHeight + 1 && size > MIN_FIT_PX) {
          size -= 1;
          text.style.fontSize = `${size}px`;
        }
      };
      fit();
      const sizes = new ResizeObserver(fit);
      sizes.observe(box);
      const content = new MutationObserver(fit);
      content.observe(box, { childList: true, subtree: true, characterData: true });
      window.addEventListener(VIEWPORT_CHANGE, fit);
      window.addEventListener("resize", fit);
      void document.fonts?.ready.then(fit);
      return () => {
        live = false;
        sizes.disconnect();
        content.disconnect();
        window.removeEventListener(VIEWPORT_CHANGE, fit);
        window.removeEventListener("resize", fit);
      };
    },
    [selector],
  );
}
