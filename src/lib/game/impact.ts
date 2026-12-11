import { tierInfo } from "./resolver";

/**
 * How hard each answer "lands": screen shake, blur, color flash, particles and haptics, per tier.
 * Rarer answers hit harder. Every number lives in this one table so it's easy to tune.
 */

export type ParticleKind = "dust" | "leaf" | "spark" | "confetti";

export interface Impact {
  /** Peak screen shake, px. */
  shakePx: number;
  /** How long the shake takes to settle, ms. */
  shakeMs: number;
  /** "no" = sideways head-shake for a miss; "quake" = shake in every direction. */
  shakeStyle: "no" | "quake";
  /** Peak blur on the scene, px. */
  blurPx: number;
  /** Full-screen flash color (null = none). */
  flash: string | null;
  flashOpacity: number;
  /** 0–1: how dark the screen edges get (Krillion-style "going deeper"). */
  vignette: number;
  particles: number;
  particleKind: ParticleKind;
  /** Extra camera zoom for a moment, added to the run zoom. */
  zoomPunch: number;
  /** navigator.vibrate pattern; empty = none. */
  hapticMs: readonly number[];
  /** How long the bear scrambles up, ms. */
  climbMs: number;
}

export const IMPACT: Readonly<Record<number, Impact>> = {
  0: { shakePx: 5, shakeMs: 300, shakeStyle: "no", blurPx: 0, flash: "#D9381E", flashOpacity: 0.25, vignette: 0.2, particles: 0, particleKind: "dust", zoomPunch: 0, hapticMs: [40], climbMs: 0 },
  10: { shakePx: 0, shakeMs: 0, shakeStyle: "quake", blurPx: 0, flash: null, flashOpacity: 0, vignette: 0, particles: 4, particleKind: "dust", zoomPunch: 0, hapticMs: [], climbMs: 1600 },
  15: { shakePx: 1, shakeMs: 200, shakeStyle: "quake", blurPx: 0, flash: "#B45309", flashOpacity: 0.1, vignette: 0, particles: 6, particleKind: "dust", zoomPunch: 0, hapticMs: [10], climbMs: 1800 },
  30: { shakePx: 2, shakeMs: 250, shakeStyle: "quake", blurPx: 0, flash: "#003262", flashOpacity: 0.12, vignette: 0.05, particles: 10, particleKind: "dust", zoomPunch: 0.01, hapticMs: [15], climbMs: 2400 },
  60: { shakePx: 4, shakeMs: 400, shakeStyle: "quake", blurPx: 1, flash: "#2E6F40", flashOpacity: 0.18, vignette: 0.15, particles: 16, particleKind: "leaf", zoomPunch: 0.02, hapticMs: [25], climbMs: 3000 },
  85: { shakePx: 7, shakeMs: 550, shakeStyle: "quake", blurPx: 2, flash: "#5B3A8C", flashOpacity: 0.3, vignette: 0.45, particles: 22, particleKind: "spark", zoomPunch: 0.035, hapticMs: [30, 40, 30], climbMs: 3400 },
  100: { shakePx: 12, shakeMs: 800, shakeStyle: "quake", blurPx: 3, flash: "#FDB515", flashOpacity: 0.5, vignette: 0.35, particles: 40, particleKind: "confetti", zoomPunch: 0.06, hapticMs: [40, 30, 40, 30, 80], climbMs: 3800 },
};

/** The impact for a tier. Legacy tiers (35, 65) map like tierInfo; unknown scores fall back to Plankton. */
export function impactFor(pts: number): Impact {
  const tier = tierInfo(pts).pts;
  if (tier === 0 && pts !== 0) return IMPACT[10];
  return IMPACT[tier] ?? IMPACT[10];
}

const REDUCED_CAP = 0.15;

/** Under reduced motion: no shake, blur, zoom or particles; just a soft flash. Returns a new object. */
export function scaledImpact(impact: Impact, reduced: boolean): Impact {
  if (!reduced) return impact;
  return {
    ...impact,
    shakePx: 0,
    shakeMs: 0,
    blurPx: 0,
    zoomPunch: 0,
    particles: 0,
    flashOpacity: Math.min(REDUCED_CAP, impact.flashOpacity),
    vignette: Math.min(REDUCED_CAP, impact.vignette),
  };
}
