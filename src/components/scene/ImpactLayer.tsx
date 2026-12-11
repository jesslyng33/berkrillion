"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { impactFor, scaledImpact, type ParticleKind } from "@/lib/game/impact";
import { mulberry32 } from "@/lib/random";

export interface ImpactEvent {
  id: number;
  tier: number;
}

/** Where the burst starts: about where the bear sits during a run (right of the tower, lower middle). */
const ORIGIN = { left: "53%", top: "60%" };
const LINGER_MS = 1800;

const PARTICLE_COLORS: Record<ParticleKind, readonly string[]> = {
  dust: ["#d6cfbf", "#b8ae99", "#ffffff"],
  leaf: ["#2E6F40", "#4fa368", "#86c26b"],
  spark: ["#a78bfa", "#5B3A8C", "#e9d5ff", "#ffffff"],
  confetti: ["#FDB515", "#003262", "#ffffff", "#D9381E", "#ffd766"],
};

/**
 * Full-screen flash, edge darkening and a particle burst when an answer lands.
 * Sits over the Campanile scene and under the HUD and game cards. Strength comes from lib/game/impact.
 */
export default function ImpactLayer({ impact }: { impact: ImpactEvent | null }) {
  const reduce = !!useReducedMotion();
  const [shown, setShown] = useState<ImpactEvent | null>(null);

  useEffect(() => {
    if (!impact) return;
    setShown(impact);
    const id = window.setTimeout(() => setShown((s) => (s?.id === impact.id ? null : s)), LINGER_MS + 400);
    return () => window.clearTimeout(id);
  }, [impact]);

  if (!shown) return null;
  const fx = scaledImpact(impactFor(shown.tier), reduce);
  const deep = shown.tier >= 85;

  return (
    <div key={shown.id} className="pointer-events-none fixed inset-0 z-10 overflow-hidden" aria-hidden="true">
      {fx.flash && fx.flashOpacity > 0 && (
        <motion.div
          className="absolute inset-0"
          style={{ background: `radial-gradient(circle at ${ORIGIN.left} ${ORIGIN.top}, ${fx.flash} 0%, ${fx.flash}00 70%)` }}
          initial={{ opacity: 0 }}
          animate={{ opacity: [0, fx.flashOpacity, 0] }}
          transition={{ duration: deep ? 1.1 : 0.6, times: [0, 0.12, 1], ease: "easeOut" }}
        />
      )}
      {fx.vignette > 0 && (
        <motion.div
          className="absolute inset-0"
          style={{ background: "radial-gradient(ellipse at center, transparent 45%, #05070a 100%)" }}
          initial={{ opacity: 0 }}
          animate={{ opacity: [0, fx.vignette, fx.vignette, 0] }}
          transition={{ duration: LINGER_MS / 1000, times: [0, 0.15, deep ? 0.6 : 0.3, 1], ease: "easeInOut" }}
        />
      )}
      {shown.tier >= 100 && !reduce && <GoldRays />}
      {fx.particles > 0 && <Burst seed={shown.id} count={fx.particles} kind={fx.particleKind} />}
    </div>
  );
}

function Burst({ seed, count, kind }: { seed: number; count: number; kind: ParticleKind }) {
  const parts = useMemo(() => {
    const rand = mulberry32(seed);
    const colors = PARTICLE_COLORS[kind];
    return Array.from({ length: count }, () => {
      // Mostly upward: the climb goes up, so the burst does too.
      const angle = -Math.PI / 2 + (rand() - 0.5) * Math.PI * 1.4;
      const dist = 60 + rand() * (kind === "confetti" ? 260 : kind === "dust" ? 70 : 170);
      return {
        dx: Math.cos(angle) * dist,
        dy: Math.sin(angle) * dist,
        fall: kind === "dust" ? 10 : 40 + rand() * 80,
        spin: (rand() - 0.5) * 720,
        size: kind === "dust" ? 3 + rand() * 3 : 5 + rand() * 6,
        color: colors[Math.floor(rand() * colors.length)],
        delay: rand() * 0.12,
        dur: 0.9 + rand() * 0.7,
      };
    });
  }, [seed, count, kind]);

  return (
    <div className="absolute" style={ORIGIN}>
      {parts.map((p, i) => (
        <motion.span
          key={i}
          className="absolute block"
          style={{
            width: p.size,
            height: kind === "confetti" ? p.size * 0.45 : p.size,
            background: p.color,
            borderRadius: kind === "leaf" ? "0 70% 0 70%" : kind === "confetti" ? 1 : "50%",
            boxShadow: kind === "spark" ? `0 0 8px ${p.color}` : undefined,
          }}
          animate={{
            x: [0, p.dx, p.dx * 1.1],
            y: [0, p.dy, p.dy + p.fall],
            opacity: [0, 1, 0],
            rotate: [0, p.spin * 0.6, p.spin],
            scale: [0.4, 1, 0.8],
          }}
          transition={{ duration: p.dur, delay: p.delay, ease: "easeOut", times: [0, 0.55, 1] }}
        />
      ))}
    </div>
  );
}

/** Slowly turning gold sunburst behind the bear for a one-in-a-krillion answer. */
function GoldRays() {
  return (
    <motion.div
      className="absolute h-[140vmax] w-[140vmax] -translate-x-1/2 -translate-y-1/2"
      style={{
        ...ORIGIN,
        background: "repeating-conic-gradient(from 0deg, #FDB51533 0deg 8deg, transparent 8deg 22deg)",
        maskImage: "radial-gradient(circle, #000 0%, transparent 55%)",
        WebkitMaskImage: "radial-gradient(circle, #000 0%, transparent 55%)",
      }}
      initial={{ opacity: 0, rotate: 0, scale: 0.6 }}
      animate={{ opacity: [0, 1, 0], rotate: 40, scale: 1 }}
      transition={{ duration: LINGER_MS / 1000, ease: "easeOut" }}
    />
  );
}
