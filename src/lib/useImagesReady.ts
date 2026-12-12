"use client";

import { useEffect, useState } from "react";

/** Show the art anyway after this long, so a slow network never leaves a blank scene. */
const READY_TIMEOUT_MS = 2500;

/**
 * True once every image in `srcs` is downloaded and decoded (or failed, or the timeout passed).
 * Lets the scene fade its artwork in all at once instead of each piece popping in on its own.
 */
export function useImagesReady(srcs: readonly string[]): boolean {
  const [ready, setReady] = useState(false);
  const key = srcs.join("|");

  useEffect(() => {
    let cancelled = false;
    const finish = () => {
      if (!cancelled) setReady(true);
    };
    const timer = window.setTimeout(finish, READY_TIMEOUT_MS);
    const loads = key.split("|").map((src) => {
      const img = new Image();
      img.src = src;
      // decode() rejects on a broken image; a missing piece shouldn't hold back the rest.
      return img.decode().catch(() => undefined);
    });
    Promise.all(loads).then(finish);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [key]);

  return ready;
}
