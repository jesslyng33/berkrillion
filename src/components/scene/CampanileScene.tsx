"use client";

/**
 * Full-screen animated backdrop: a bear climbs Sather Tower as the player scores,
 * and the camera follows it up.
 *
 * Art lives in /public/scene (pixel art, green-screen cut out). Layers move at
 * different speeds (parallax) as the camera rises:
 *   sky (fixed) → horizon (0.08×) → clouds (0.55×) → tower + campus (1×) → foreground trees (1.35×)
 *
 * Tuning:
 *   FEET_PER_POINT (in lib/resolver) sets how fast the bear climbs
 *   COMPARISONS   height markers beside the tower, in real tower feet
 */

import { AnimatePresence, motion, useAnimate, useMotionValue, useReducedMotion, useSpring, useTransform } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { FEET_PER_POINT, TOWER_FT, tierInfo } from "@/lib/game/resolver";
import { impactFor, scaledImpact, type Impact } from "@/lib/game/impact";
import type { ImpactEvent } from "./ImpactLayer";
import { useImagesReady } from "@/lib/useImagesReady";
import { SCENE_ART_DIR, SCENE_DAY_ART } from "./art";

export { TOWER_FT };
/** Points needed to reach the top of the tower. */
export const SUMMIT_POINTS = Math.round(TOWER_FT / FEET_PER_POINT);
export const SUMMIT_FEET = TOWER_FT;

/** Game feet are already feet up the real 307 ft tower; this just keeps them in range. */
export const towerFeetFor = (feet: number): number => Math.round(Math.min(TOWER_FT, Math.max(0, feet)));
const PERCH_FT = 245; // the climber stops on the ledge under the belfry
const TOWER_SCREENS = 3.4; // tower height in viewport heights

// Measured from the art files.
const TOWER_ASPECT = 542 / 5424; // width / height of tower.webp
const SHAFT_HALF = 0.405; // shaft half-width as a fraction of the image width
const GROUND_ASPECT = 3200 / 620; // ground.webp
const GROUND_GAP = 0.117; // gap between the balustrades, as a fraction of ground width
const GROUND_STAIRS_TOP = 0.592; // top of the stairs, as a fraction of ground height from the top
const HORIZON_ASPECT = 3200 / 416;
const LAWN = "#648f47"; // matches the bottom edge of ground.webp

const ART = SCENE_ART_DIR;
/** How long after the day art loads to start fetching the night tower. */
const NIGHT_ART_DELAY_MS = 3000;
const NIGHT_FILTER = "brightness(0.42) saturate(0.75) hue-rotate(-8deg)";
const SUNSET_FILTER = "brightness(0.92) saturate(1.2) hue-rotate(-10deg) sepia(0.2)";

// Berkeley landmarks at the same height. approx = estimated from the number of stories, not a published figure.
type Comparison = { ft: number; label: string; approx?: boolean };
const COMPARISONS: Comparison[] = [
  { ft: 60, label: "Wheeler Hall", approx: true },
  { ft: 100, label: "Doe Library", approx: true },
  { ft: 195, label: "Tallest building in Berkeley" }, // Residence Inn, downtown
  { ft: 200, label: "Campanile observation deck" },
  { ft: 285, label: "Stanford's Hoover Tower" },
  { ft: 307, label: "Top of the Campanile" },
];
const ftLabel = (c: Comparison) => `${c.ft} ft`;

/** A height-only change smaller than this is a phone's URL bar sliding in or out: not worth re-laying out the scene. */
const URL_BAR_MAX_PX = 120;

const readViewport = () =>
  typeof window === "undefined" ? { w: 1200, h: 800 } : { w: window.innerWidth, h: window.innerHeight };

function useViewport() {
  // Read the real size on the first render (the scene only renders in the browser), so the first frame
  // isn't laid out for a made-up 800px screen and then snapped to the real one.
  const [size, setSize] = useState(readViewport);
  useEffect(() => {
    const read = () =>
      setSize((prev) => {
        const next = readViewport();
        const urlBarOnly = next.w === prev.w && Math.abs(next.h - prev.h) < URL_BAR_MAX_PX;
        return urlBarOnly ? prev : next;
      });
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, []);
  return size;
}

/** Layout in px, derived from the viewport height so everything stays aligned. */
function layoutFor(h: number) {
  const towerH = h * TOWER_SCREENS;
  const towerW = towerH * TOWER_ASPECT;
  const groundW = towerW / (GROUND_GAP * 0.97); // tower fits just inside the balustrade gap
  const groundH = groundW / GROUND_ASPECT;
  const towerBottom = groundH * (1 - GROUND_STAIRS_TOP) - groundH * 0.015; // tucked behind the top step
  return { h, towerH, towerW, groundW, groundH, towerBottom };
}
type Layout = ReturnType<typeof layoutFor>;

const ftToY = (L: Layout, ft: number) => L.towerBottom + (ft / TOWER_FT) * L.towerH;

/** Dev only: add ?climb=900 to the URL to preview the scene at 900 game feet. */
function useClimbOverride(): number | null {
  const [v, setV] = useState<number | null>(null);
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const read = () => {
      const raw = new URLSearchParams(window.location.search).get("climb");
      setV(raw === null || Number.isNaN(Number(raw)) ? null : Number(raw));
    };
    read();
    const id = window.setInterval(read, 500);
    return () => window.clearInterval(id);
  }, []);
  return v;
}

type TimeOfDay = "day" | "sunset" | "night";

interface Props {
  feet: number;
  timeOfDay: TimeOfDay;
  /** "run" holds the climber higher on screen (the game panel covers the bottom) and shows the HUD. */
  mode?: "home" | "run";
  /** The answer that just landed: shakes the scene and sends the bear up, harder for rarer tiers. */
  impact?: ImpactEvent | null;
}

/** How far the scene zooms in during a game (1 = no zoom). */
const RUN_ZOOM = 1.25;
/** Resting zoom on the home screen: close enough that the base and the climber actually read, not just tower shaft. */
const HOME_ZOOM = 1;
/** Speed of the zoom and camera move when a game starts or ends. Lower stiffness = slower (this settles in ~5s). */
const CAMERA_EASE = { stiffness: 1.5, damping: 3 };

export default function CampanileScene({ feet: realFeet, timeOfDay, mode = "home", impact = null }: Props) {
  const night = timeOfDay === "night";
  const sunset = timeOfDay === "sunset";
  const override = useClimbOverride();
  const feet = override ?? realFeet;
  const { w, h } = useViewport();
  const artReady = useImagesReady(SCENE_DAY_ART);
  const artFade = { opacity: artReady ? 1 : 0, transition: "opacity 400ms ease-out" };
  // The night tower stays out of the first load: it's fetched a moment after the day art is in (so the first
  // switch to night still cross-fades), or right away if night mode comes on before then.
  const [nightSeen, setNightSeen] = useState(night);
  useEffect(() => {
    if (night) {
      setNightSeen(true);
      return;
    }
    if (!artReady) return;
    const id = window.setTimeout(() => setNightSeen(true), NIGHT_ART_DELAY_MS);
    return () => window.clearTimeout(id);
  }, [night, artReady]);
  const L = layoutFor(h);
  const reduce = useReducedMotion();
  // Climber's height on screen, as a fraction from the bottom. Home sits much higher than it used to (0.42):
  // at 0.42 the ground itself landed exactly at the bottom clamp, so the base and the climber sat right behind
  // the home screen's buttons instead of in the open space above them.
  const focus = mode === "run" ? 0.37 : 0.5;

  const target = Math.min(1, Math.max(0, feet / SUMMIT_FEET));
  const progress = useSpring(target, { stiffness: 16, damping: 12, mass: 1.3 }); // lower stiffness = slower climb
  useEffect(() => progress.set(target), [target, progress]);

  const hMv = useMotionValue(h);
  // Camera framing eases between home and game together with the zoom, so starting a climb is one smooth move.
  const focusMv = useSpring(focus, CAMERA_EASE);
  // Ground stays pinned to the bottom during a run, so the campus art fills the screen behind the input. Home
  // instead gets a permissive floor (never the binding constraint) so `focus` alone decides how far it lifts.
  const RUN_LIFT = 0;
  const HOME_FLOOR = 1;
  const floorMv = useSpring(mode === "run" ? -RUN_LIFT : -HOME_FLOOR, CAMERA_EASE);
  useEffect(() => hMv.set(h), [h, hMv]);
  useEffect(() => focusMv.set(focus), [focus, focusMv]);
  useEffect(() => floorMv.set(mode === "run" ? -RUN_LIFT : -HOME_FLOOR), [mode, floorMv]);

  // During a run the whole scene zooms in a little toward the middle of the screen, so the climb is the focus;
  // at rest on home it zooms in modestly too, so the base and the climber actually read.
  const zoom = useSpring(1, CAMERA_EASE);
  useEffect(() => zoom.set(mode === "run" && !reduce ? RUN_ZOOM : mode === "home" && !reduce ? HOME_ZOOM : 1), [mode, reduce, zoom]);

  // Going home snaps straight back to the base: no panning down the tower or sliding the bear down.
  // (Declared after the effects above so it cancels the animations they just started.)
  useEffect(() => {
    if (mode !== "home" || target !== 0) return;
    progress.jump(0);
    zoom.jump(reduce ? 1 : HOME_ZOOM);
    focusMv.jump(focus);
    floorMv.jump(-HOME_FLOOR);
  }, [mode, target, focus, progress, zoom, focusMv, floorMv, reduce]);

  const climberY = useTransform([progress, hMv], ([p, hv]: number[]) => ftToY(layoutFor(hv), Math.min(p * TOWER_FT, PERCH_FT)));
  const cam = useTransform([climberY, hMv, focusMv, floorMv], ([y, hv, f, floor]: number[]) => {
    const l = layoutFor(hv);
    const top = l.towerBottom + l.towerH + hv * 0.16 - hv; // spire tip ~16% below the top edge
    return Math.max(floor * hv, Math.min(y - f * hv, top));
  });
  const climberLift = useTransform(climberY, (y) => -y);
  const yFar = useTransform(cam, (v) => v * 0.08);
  const yClouds = useTransform(cam, (v) => v * 0.55);
  const yFront = useTransform(cam, (v) => (v > 0 ? v * 1.35 : v)); // stays planted when the ground is lifted
  const highSky = useTransform(progress, [0, 1], [0, 1]);


  // Each answer that lands: pop its points over the bear and send it scrambling up.
  // Rarer tiers climb longer and faster.
  const [pop, setPop] = useState<{ id: number; pts: number; color: string } | null>(null);
  const [climb, setClimb] = useState<{ stepMs: number } | null>(null);
  useEffect(() => {
    if (!impact || impact.tier <= 0) return;
    const fx = impactFor(impact.tier);
    setPop({ id: impact.id, pts: impact.tier, color: tierInfo(impact.tier).color });
    setClimb({ stepMs: impact.tier >= 85 ? 105 : impact.tier >= 60 ? 125 : 150 });
    const id = window.setTimeout(() => setClimb(null), fx.climbMs);
    return () => window.clearTimeout(id);
  }, [impact]);

  // Screen shake, blur and a quick zoom punch, scaled by tier.
  const [shakeRef, animateShake] = useAnimate<HTMLDivElement>();
  useEffect(() => {
    if (!impact || !shakeRef.current) return;
    playShake(animateShake, shakeRef.current, scaledImpact(impactFor(impact.tier), !!reduce));
  }, [impact, reduce, animateShake, shakeRef]);

  const climbedFt = Math.round(target * TOWER_FT);

  // "Passed Doe Library": a chip over the bear when the climb crosses a landmark during a game.
  const [landmark, setLandmark] = useState<{ id: number; label: string } | null>(null);
  const prevClimbed = useRef(climbedFt);
  useEffect(() => {
    const from = prevClimbed.current;
    prevClimbed.current = climbedFt;
    if (mode !== "run" || climbedFt <= from) return;
    const passed = COMPARISONS.filter((c) => c.ft > from && c.ft <= climbedFt).pop();
    if (passed) setLandmark({ id: Date.now(), label: passed.label });
  }, [climbedFt, mode]);
  const roomForLabels = mode === "run" && w > L.towerW + 380; // height markers only during a game
  const bearH = Math.max(52, h * 0.1);
  const bearW = bearH * 0.7;
  const dim = night ? NIGHT_FILTER : sunset ? SUNSET_FILTER : undefined;
  // Zoom toward the middle of the screen, where the camera keeps the bear, so the tower stays centered
  // and the spire stays in view at the top.
  const zoomOrigin = useTransform(focusMv, (f) => `50% ${(1 - f) * 100}%`);

  const sky = night
    ? { low: "linear-gradient(180deg,#070d1f 0%,#13203f 60%,#24345a 100%)", high: "linear-gradient(180deg,#02050d 0%,#0a1430 70%,#16244a 100%)" }
    : sunset
      ? { low: "linear-gradient(180deg,#2b2140 0%,#8a4a6b 45%,#f0834e 75%,#ffd08a 100%)", high: "linear-gradient(180deg,#1b1733 0%,#5c3a63 55%,#c9683f 100%)" }
      : { low: "linear-gradient(180deg,#4a9be6 0%,#8cc8f2 55%,#d6ecfa 100%)", high: "linear-gradient(180deg,#14569f 0%,#4f9be3 60%,#b3dbf7 100%)" };

  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
      <div ref={shakeRef} className="absolute inset-0">
      <motion.div className="absolute inset-0" style={{ scale: zoom, transformOrigin: zoomOrigin }}>
      {/* Sky: deepens as you climb */}
      <div className="absolute inset-0" style={{ background: sky.low }} />
      <motion.div className="absolute inset-0" style={{ background: sky.high, opacity: highSky }} />
      {night && <Moon h={h} />}
      {night && <Stars />}

      {/* Horizon: the Bay, SF and the Golden Gate */}
      <motion.div className="absolute left-1/2" style={{ bottom: L.groundH * 0.25, y: yFar, x: "-50%", width: Math.max(w, h * 0.34 * HORIZON_ASPECT), ...artFade }}>
        <img src={`${ART}/horizon.webp`} alt="" className="block w-full" style={{ filter: dim }} draggable={false} />
        {/* the East Bay hills continue below the image edge */}
        <div className="absolute inset-x-0 top-full -mt-px" style={{ height: h * 2, background: "#47696f", filter: dim }} />
      </motion.div>

      {/* Clouds */}
      <motion.div className="absolute inset-0" style={{ y: yClouds }}>
        {CLOUDS.map((c, i) => (
          <Cloud key={i} {...c} h={h} night={night} sunset={sunset} still={!!reduce} />
        ))}
      </motion.div>

      {/* The world: tower, campus, climber */}
      <motion.div className="absolute inset-0" style={{ y: cam, ...artFade }}>
        {/* tower (day and night art cross-fade) */}
        <div className="absolute left-1/2" style={{ bottom: L.towerBottom, width: L.towerW, height: L.towerH, marginLeft: -L.towerW / 2 }}>
          <img src={`${ART}/tower.webp`} alt="" className="absolute inset-0 h-full w-full transition-opacity duration-700" style={{ opacity: night ? 0 : 1 }} draggable={false} />
          {nightSeen && (
            <img src={`${ART}/tower-night.webp`} alt="" className="absolute inset-0 h-full w-full transition-opacity duration-700" style={{ opacity: night ? 1 : 0 }} draggable={false} />
          )}
        </div>

        {roomForLabels && <HeightTape L={L} />}
        {roomForLabels && <Comparisons L={L} climbedFt={climbedFt} />}

        {/* campus ground in front of the tower base, with lawn extending below and to the sides */}
        <div className="absolute inset-x-0 bottom-0" style={{ height: L.groundH * 0.3, background: LAWN, filter: dim }} />
        <div className="absolute inset-x-0" style={{ top: "100%", height: h, background: LAWN, filter: dim }} />
        {/* mirrored copy of the lawn art just below the ground image, so any lifted edge stays textured */}
        <div
          className="absolute left-1/2"
          style={{
            top: "100%",
            width: L.groundW,
            height: L.groundH * 0.3,
            marginLeft: -L.groundW / 2,
            backgroundImage: `url(${ART}/ground.webp)`,
            backgroundSize: `${L.groundW}px ${L.groundH}px`,
            backgroundPosition: "center bottom",
            transform: "scaleY(-1)",
            filter: dim,
          }}
        />
        <img
          src={`${ART}/ground.webp`}
          alt=""
          className="absolute bottom-0 left-1/2 block max-w-none"
          style={{ width: L.groundW, height: L.groundH, marginLeft: -L.groundW / 2, filter: dim }}
          draggable={false}
        />

        <Birds bottom={L.towerBottom + L.towerH * 0.78} still={!!reduce} night={night} />

        {/* the climber, hugging the right edge of the shaft */}
        <motion.div
          className="absolute bottom-0"
          style={{ left: `calc(50% + ${L.towerW * SHAFT_HALF - bearW * 0.4}px)`, width: bearW, height: bearH, y: climberLift }}
        >
          <ClimberBear climbing={!!climb && !reduce} stepMs={climb?.stepMs ?? 150} celebrating={target >= 1} night={night} sunset={sunset} />
          <AnimatePresence>
            {pop && (
              <motion.div
                key={pop.id}
                className="absolute right-0 whitespace-nowrap font-display font-black"
                style={{
                  bottom: "105%",
                  fontSize: Math.max(28, h * (pop.pts >= 85 ? 0.075 : 0.06)),
                  color: pop.pts >= 100 ? "#FDB515" : pop.color,
                  WebkitTextStroke: "2px #18181b",
                  textShadow: "3px 3px 0 #18181b",
                  paintOrder: "stroke fill",
                }}
                initial={{ opacity: 0, y: 20, scale: 0.5 }}
                animate={{ opacity: [0, 1, 1, 0], y: -h * 0.12, scale: 1 }}
                transition={{ duration: 2, times: [0, 0.15, 0.7, 1], ease: "easeOut" }}
                onAnimationComplete={() => setPop((p) => (p?.id === pop.id ? null : p))}
              >
                +{pop.pts}
              </motion.div>
            )}
          </AnimatePresence>
          <AnimatePresence>
            {landmark && (
              <motion.div
                key={landmark.id}
                className="absolute right-0 whitespace-nowrap rounded-md border-2 border-ink bg-gold px-2 py-0.5 font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#18181B]"
                style={{ top: "105%", boxShadow: "2px 2px 0 #18181b" }}
                initial={{ opacity: 0, y: 6, scale: 0.8 }}
                animate={{ opacity: [0, 1, 1, 0], y: 0, scale: 1 }}
                transition={{ duration: 2.6, delay: 1.1, times: [0, 0.12, 0.8, 1] }}
                onAnimationComplete={() => setLandmark((l) => (l?.id === landmark.id ? null : l))}
              >
                ▲ Passed {landmark.label}
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </motion.div>

      {/* Foreground: pollarded plane trees, moving faster than the world */}
      <motion.div className="absolute inset-0" style={{ y: yFront, ...artFade }}>
        <img src={`${ART}/tree.webp`} alt="" className="absolute block" style={{ left: -h * 0.12, bottom: -h * 0.05, height: h * 0.62, filter: dim }} draggable={false} />
        <img
          src={`${ART}/tree.webp`}
          alt=""
          className="absolute block"
          style={{ right: -h * 0.14, bottom: -h * 0.07, height: h * 0.55, transform: "scaleX(-1)", filter: dim }}
          draggable={false}
        />
      </motion.div>
      </motion.div>
      </div>

      {/* Wind streaks high up the tower */}
      {mode === "run" && !reduce && target > 0.6 && <Wind night={night} />}
    </div>
  );
}

type AnimateFn = ReturnType<typeof useAnimate<HTMLDivElement>>[1];

/** Shake (decaying), blur and zoom punch on the whole scene for one landed answer. */
function playShake(animate: AnimateFn, el: HTMLDivElement, fx: Impact): void {
  const a = fx.shakePx;
  if (a > 0) {
    const sideways = fx.shakeStyle === "no";
    const x = sideways ? [0, -a, a, -a * 0.6, a * 0.35, 0] : [0, -a, a * 0.8, -a * 0.55, a * 0.35, -a * 0.15, 0];
    const y = sideways ? x.map(() => 0) : [0, a * 0.6, -a * 0.7, a * 0.45, -a * 0.25, a * 0.1, 0];
    animate(el, { x, y }, { duration: fx.shakeMs / 1000, ease: "easeOut" });
  }
  if (fx.blurPx > 0) animate(el, { filter: [`blur(${fx.blurPx}px)`, "blur(0px)"] }, { duration: 0.45, ease: "easeOut" });
  if (fx.zoomPunch > 0) animate(el, { scale: [1, 1 + fx.zoomPunch, 1] }, { duration: 0.5, times: [0, 0.2, 1], ease: "easeOut" });
}

function Wind({ night }: { night: boolean }) {
  const color = night ? "#c7d2e6" : "#ffffff";
  return (
    <div className="absolute inset-0">
      {[18, 41, 66].map((top, i) => (
        <span
          key={top}
          className="wind-streak absolute h-px w-[22vw] rounded-full"
          style={{ top: `${top}%`, background: `linear-gradient(90deg, transparent, ${color}, transparent)`, animationDelay: `${i * 1.3}s` }}
        />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Climber                                                             */
/* ------------------------------------------------------------------ */

const CLIMB_CYCLE = [1, 2, 3, 2];

/** Sprite frames: 1 left arm up, 2 arms level, 3 right arm up, 4 celebrating. */
function ClimberBear({ climbing, stepMs, celebrating, night, sunset }: { climbing: boolean; stepMs: number; celebrating: boolean; night: boolean; sunset: boolean }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!climbing) return;
    const id = window.setInterval(() => setStep((s) => s + 1), stepMs);
    return () => window.clearInterval(id);
  }, [climbing, stepMs]);
  const frame = climbing ? CLIMB_CYCLE[step % CLIMB_CYCLE.length] : celebrating ? 4 : 2;
  return (
    <motion.div
      className="h-full w-full"
      animate={climbing ? { y: [0, -4, 0] } : { y: [0, -2, 0] }}
      transition={{ duration: climbing ? 0.3 : 2.4, repeat: Infinity, ease: "easeInOut" }}
    >
      {/* Each frame's canvas is a different width (arms in vs. out), so the height is locked and the width
          left to its own intrinsic ratio: object-contain inside a shared box would instead rescale the
          whole bear shorter whenever a wider frame became width-constrained, making it visibly bob. */}
      {[1, 2, 3, 4].map((f) => (
        <img
          key={f}
          src={`${ART}/bear-${f}.webp`}
          alt=""
          className="absolute bottom-0 left-1/2 h-full w-auto -translate-x-1/2"
          style={{ opacity: f === frame ? 1 : 0, filter: night ? "brightness(0.8)" : sunset ? "brightness(0.95) sepia(0.15)" : undefined }}
          draggable={false}
        />
      ))}
    </motion.div>
  );
}

/* ------------------------------------------------------------------ */
/* Height markers                                                      */
/* ------------------------------------------------------------------ */

/** Real-world things the same height, beside the tower. */
function Comparisons({ L, climbedFt }: { L: Layout; climbedFt: number }) {
  return (
    <>
      {COMPARISONS.map((c) => {
        const passed = climbedFt >= c.ft;
        return (
          <div key={c.ft} className="absolute flex items-center gap-1.5" style={{ bottom: ftToY(L, c.ft) - 11, left: `calc(50% + ${L.towerW / 2 + 12}px)` }}>
            <span className="h-0 w-8 border-t-2 border-dashed border-ink/40" />
            <span
              className={`rounded-md border-2 border-ink px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wider ${passed ? "bg-gold text-[#18181B]" : "bg-surface text-ink"}`}
            >
              {passed ? "✓ " : ""}
              {c.label} · {ftLabel(c)}
            </span>
          </div>
        );
      })}
    </>
  );
}

/** Tick marks for the tower's real height, 0–307 ft. */
function HeightTape({ L }: { L: Layout }) {
  const marks = [...Array.from({ length: 13 }, (_, i) => i * 25), TOWER_FT]; // every 25 ft (0–300), plus the top
  return (
    <>
      {marks.map((ft) => (
        <div
          key={ft}
          className="absolute flex items-center gap-1.5"
          style={{ bottom: L.towerBottom + (ft / TOWER_FT) * L.towerH - 8, right: `calc(50% + ${L.towerW / 2 + 14}px)` }}
        >
          <span className="rounded bg-surface/80 px-1.5 font-mono text-[11px] font-bold text-ink">{ft} ft</span>
          <span className="h-0.5 w-5 bg-ink/50" />
        </div>
      ))}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Sky                                                                 */
/* ------------------------------------------------------------------ */

const CLOUDS = [
  { x: 4, y: 0.7, s: 1.0, d: 70, img: 1 },
  { x: 64, y: 0.95, s: 0.7, d: 90, img: 3 },
  { x: 26, y: 1.4, s: 0.9, d: 80, img: 2 },
  { x: 76, y: 1.65, s: 1.1, d: 65, img: 1 },
  { x: 8, y: 2.05, s: 0.8, d: 95, img: 3 },
  { x: 54, y: 2.3, s: 1.2, d: 75, img: 2 },
  { x: 82, y: 2.7, s: 0.8, d: 85, img: 3 },
  { x: 18, y: 2.95, s: 1.0, d: 70, img: 1 },
  { x: 66, y: 3.25, s: 0.9, d: 100, img: 2 },
];

function Cloud({ x, y, s, d, img, h, night, sunset, still }: (typeof CLOUDS)[number] & { h: number; night: boolean; sunset: boolean; still: boolean }) {
  // Clear night sky for the moon and stars to read against; warm, glowing clouds at sunset.
  return (
    <motion.img
      src={`${ART}/cloud-${img}.webp`}
      alt=""
      className="absolute block"
      style={{
        left: `${x}%`,
        bottom: y * h,
        width: h * 0.3 * s,
        opacity: night ? 0 : sunset ? 0.85 : 0.95,
        filter: sunset ? "brightness(0.95) saturate(1.3) sepia(0.35) hue-rotate(-14deg)" : undefined,
      }}
      animate={still ? undefined : { x: [-h * 0.06, h * 0.06] }}
      transition={{ duration: d / 4, repeat: Infinity, repeatType: "mirror", ease: "easeInOut" }}
      draggable={false}
    />
  );
}

function Birds({ bottom, still, night }: { bottom: number; still: boolean; night: boolean }) {
  if (still) return null;
  const color = night ? "#c7d2e6" : "#1f2937";
  return (
    <motion.div
      className="absolute left-0"
      style={{ bottom, width: 90, height: 40 }}
      initial={{ x: "-10vw" }}
      animate={{ x: "110vw", y: [0, -30, 10, -20, 0] }}
      transition={{ duration: 28, repeat: Infinity, ease: "linear", delay: 4 }}
    >
      <svg viewBox="0 0 90 40" width="100%" height="100%" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round">
        <motion.path d="M5 20 q7 -8 14 0 q7 -8 14 0" animate={{ d: ["M5 20 q7 -8 14 0 q7 -8 14 0", "M5 16 q7 6 14 4 q7 2 14 -4"] }} transition={{ duration: 0.5, repeat: Infinity, repeatType: "mirror" }} />
        <motion.path d="M50 10 q6 -7 12 0 q6 -7 12 0" animate={{ d: ["M50 10 q6 -7 12 0 q6 -7 12 0", "M50 7 q6 5 12 3 q6 2 12 -3"] }} transition={{ duration: 0.45, repeat: Infinity, repeatType: "mirror", delay: 0.2 }} />
        <motion.path d="M38 32 q5 -6 10 0 q5 -6 10 0" animate={{ d: ["M38 32 q5 -6 10 0 q5 -6 10 0", "M38 29 q5 4 10 3 q5 1 10 -3"] }} transition={{ duration: 0.5, repeat: Infinity, repeatType: "mirror", delay: 0.1 }} />
      </svg>
    </motion.div>
  );
}

/** Full moon, high in the night sky, behind the clouds and stars. */
function Moon({ h }: { h: number }) {
  const size = h * 0.085;
  return (
    <div
      className="absolute"
      style={{ top: h * 0.07, right: "14%", width: size, height: size, filter: "drop-shadow(0 0 16px rgba(255,250,220,0.5))" }}
    >
      <svg viewBox="0 0 100 100" width="100%" height="100%">
        <circle cx="50" cy="50" r="46" fill="#f4f1de" />
        <circle cx="34" cy="38" r="7" fill="#e3ddc0" opacity="0.6" />
        <circle cx="62" cy="60" r="10" fill="#e3ddc0" opacity="0.5" />
        <circle cx="68" cy="30" r="5" fill="#e3ddc0" opacity="0.5" />
      </svg>
    </div>
  );
}

function Stars() {
  const stars = Array.from({ length: 60 }, (_, i) => ({ x: (i * 53.7) % 100, y: (i * 31.3) % 70, r: i % 7 === 0 ? 2 : 1 }));
  return (
    <div className="absolute inset-0">
      {stars.map((s, i) => (
        <span key={i} className="absolute rounded-full bg-white" style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.r, height: s.r, opacity: 0.7 }} />
      ))}
    </div>
  );
}
