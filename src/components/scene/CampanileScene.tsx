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

import { AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { FEET_PER_POINT, TOWER_FT } from "@/lib/game/resolver";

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

const ART = "/scene";
const NIGHT_FILTER = "brightness(0.42) saturate(0.75) hue-rotate(-8deg)";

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

function useViewport() {
  const [size, setSize] = useState({ w: 1200, h: 800 });
  useEffect(() => {
    const read = () => setSize({ w: window.innerWidth, h: window.innerHeight });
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

interface Props {
  feet: number;
  night: boolean;
  /** "run" holds the climber higher on screen (the game panel covers the bottom) and shows the HUD. */
  mode?: "home" | "run";
}

/** How far the scene zooms in during a game (1 = no zoom). */
const RUN_ZOOM = 1.25;
/** Speed of the zoom and camera move when a game starts or ends. Lower stiffness = slower (this settles in ~5s). */
const CAMERA_EASE = { stiffness: 1.5, damping: 3 };

export default function CampanileScene({ feet: realFeet, night, mode = "home" }: Props) {
  const override = useClimbOverride();
  const feet = override ?? realFeet;
  const { w, h } = useViewport();
  const L = layoutFor(h);
  const reduce = useReducedMotion();
  const focus = mode === "run" ? 0.37 : 0.42; // climber's height on screen, as a fraction from the bottom

  const target = Math.min(1, Math.max(0, feet / SUMMIT_FEET));
  const progress = useSpring(target, { stiffness: 16, damping: 12, mass: 1.3 }); // lower stiffness = slower climb
  useEffect(() => progress.set(target), [target, progress]);

  const hMv = useMotionValue(h);
  // Camera framing eases between home and game together with the zoom, so starting a climb is one smooth move.
  const focusMv = useSpring(focus, CAMERA_EASE);
  // On the home screen the ground stays pinned to the bottom edge; during a run it lifts above the game panel.
  // During a run the ground lifts only by about the game card's height (as a fraction of the screen),
  // so the campus art still reaches the bottom edge instead of leaving a plain fill below it.
  const RUN_LIFT = 0.13;
  const floorMv = useSpring(mode === "run" ? -RUN_LIFT : 0, CAMERA_EASE);
  useEffect(() => hMv.set(h), [h, hMv]);
  useEffect(() => focusMv.set(focus), [focus, focusMv]);
  useEffect(() => floorMv.set(mode === "run" ? -RUN_LIFT : 0), [mode, floorMv]);

  // During a run the whole scene zooms in a little toward the middle of the screen, so the climb is the focus.
  const zoom = useSpring(1, CAMERA_EASE);
  useEffect(() => zoom.set(mode === "run" && !reduce ? RUN_ZOOM : 1), [mode, reduce, zoom]);

  // Going home snaps straight back to the base: no panning down the tower or sliding the bear down.
  // (Declared after the effects above so it cancels the animations they just started.)
  useEffect(() => {
    if (mode !== "home" || target !== 0) return;
    progress.jump(0);
    zoom.jump(1);
    focusMv.jump(focus);
    floorMv.jump(0);
  }, [mode, target, focus, progress, zoom, focusMv, floorMv]);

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


  // Each time the climb goes up: pop the points and animate the climber.
  const [pop, setPop] = useState<{ id: number; pts: number } | null>(null);
  const [climbing, setClimbing] = useState(false);
  const prevFeet = useRef(feet);
  useEffect(() => {
    const gained = feet - prevFeet.current;
    prevFeet.current = feet;
    if (gained <= 0) return;
    setPop({ id: Date.now(), pts: Math.round(gained / 3) });
    setClimbing(true);
    const id = window.setTimeout(() => setClimbing(false), 3400);
    return () => window.clearTimeout(id);
  }, [feet]);

  const climbedFt = Math.round(target * TOWER_FT);
  const roomForLabels = mode === "run" && w > L.towerW + 380; // height markers only during a game
  const bearH = Math.max(52, h * 0.1);
  const bearW = bearH * 0.7;
  const dim = night ? NIGHT_FILTER : undefined;
  // Zoom toward the middle of the screen, where the camera keeps the bear, so the tower stays centered
  // and the spire stays in view at the top.
  const zoomOrigin = useTransform(focusMv, (f) => `50% ${(1 - f) * 100}%`);

  const sky = night
    ? { low: "linear-gradient(180deg,#070d1f 0%,#13203f 60%,#24345a 100%)", high: "linear-gradient(180deg,#02050d 0%,#0a1430 70%,#16244a 100%)" }
    : { low: "linear-gradient(180deg,#4a9be6 0%,#8cc8f2 55%,#d6ecfa 100%)", high: "linear-gradient(180deg,#1f6fd1 0%,#5aa6ea 60%,#b3dbf7 100%)" };

  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
      <motion.div className="absolute inset-0" style={{ scale: zoom, transformOrigin: zoomOrigin }}>
      {/* Sky: deepens as you climb */}
      <div className="absolute inset-0" style={{ background: sky.low }} />
      <motion.div className="absolute inset-0" style={{ background: sky.high, opacity: highSky }} />
      {night && <Stars />}

      {/* Horizon: the Bay, SF and the Golden Gate */}
      <motion.div className="absolute left-1/2" style={{ bottom: L.groundH * 0.25, y: yFar, x: "-50%", width: Math.max(w, h * 0.34 * HORIZON_ASPECT) }}>
        <img src={`${ART}/horizon.webp`} alt="" className="block w-full" style={{ filter: dim }} draggable={false} />
        {/* the East Bay hills continue below the image edge */}
        <div className="absolute inset-x-0 top-full -mt-px" style={{ height: h * 2, background: "#47696f", filter: dim }} />
      </motion.div>

      {/* Clouds */}
      <motion.div className="absolute inset-0" style={{ y: yClouds }}>
        {CLOUDS.map((c, i) => (
          <Cloud key={i} {...c} h={h} night={night} still={!!reduce} />
        ))}
      </motion.div>

      {/* The world: tower, campus, climber */}
      <motion.div className="absolute inset-0" style={{ y: cam }}>
        {/* tower (day and night art cross-fade) */}
        <div className="absolute left-1/2" style={{ bottom: L.towerBottom, width: L.towerW, height: L.towerH, marginLeft: -L.towerW / 2 }}>
          <img src={`${ART}/tower.webp`} alt="" className="absolute inset-0 h-full w-full transition-opacity duration-700" style={{ opacity: night ? 0 : 1 }} draggable={false} />
          <img src={`${ART}/tower-night.webp`} alt="" className="absolute inset-0 h-full w-full transition-opacity duration-700" style={{ opacity: night ? 1 : 0 }} draggable={false} />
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
          <ClimberBear climbing={climbing && !reduce} celebrating={target >= 1} night={night} />
          <AnimatePresence>
            {pop && (
              <motion.div
                key={pop.id}
                className="absolute left-1/2 whitespace-nowrap font-display font-black text-gold"
                style={{ bottom: "105%", fontSize: Math.max(28, h * 0.06), WebkitTextStroke: "2px #18181b", textShadow: "3px 3px 0 #18181b" }}
                initial={{ opacity: 0, y: 20, x: "-50%", scale: 0.5 }}
                animate={{ opacity: [0, 1, 1, 0], y: -h * 0.12, x: "-50%", scale: 1 }}
                transition={{ duration: 2, times: [0, 0.15, 0.7, 1], ease: "easeOut" }}
                onAnimationComplete={() => setPop((p) => (p?.id === pop.id ? null : p))}
              >
                +{pop.pts}
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </motion.div>

      {/* Foreground: pollarded plane trees, moving faster than the world */}
      <motion.div className="absolute inset-0" style={{ y: yFront }}>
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
  );
}

/* ------------------------------------------------------------------ */
/* Climber                                                             */
/* ------------------------------------------------------------------ */

const CLIMB_CYCLE = [1, 2, 3, 2];

/** Sprite frames: 1 left arm up, 2 arms level, 3 right arm up, 4 celebrating. */
function ClimberBear({ climbing, celebrating, night }: { climbing: boolean; celebrating: boolean; night: boolean }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!climbing) return;
    const id = window.setInterval(() => setStep((s) => s + 1), 150);
    return () => window.clearInterval(id);
  }, [climbing]);
  const frame = climbing ? CLIMB_CYCLE[step % CLIMB_CYCLE.length] : celebrating ? 4 : 2;
  return (
    <motion.div
      className="h-full w-full"
      animate={climbing ? { y: [0, -4, 0] } : { y: [0, -2, 0] }}
      transition={{ duration: climbing ? 0.3 : 2.4, repeat: Infinity, ease: "easeInOut" }}
    >
      {[1, 2, 3, 4].map((f) => (
        <img
          key={f}
          src={`${ART}/bear-${f}.webp`}
          alt=""
          className="absolute inset-0 h-full w-full object-contain object-bottom"
          style={{ opacity: f === frame ? 1 : 0, filter: night ? "brightness(0.8)" : undefined }}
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

function Cloud({ x, y, s, d, img, h, night, still }: (typeof CLOUDS)[number] & { h: number; night: boolean; still: boolean }) {
  return (
    <motion.img
      src={`${ART}/cloud-${img}.webp`}
      alt=""
      className="absolute block"
      style={{ left: `${x}%`, bottom: y * h, width: h * 0.3 * s, opacity: night ? 0.25 : 0.95, filter: night ? "brightness(0.6)" : undefined }}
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
        <motion.path d="M5 20q7-8 14 0q7-8 14 0" animate={{ d: ["M5 20q7-8 14 0q7-8 14 0", "M5 16q7 6 14 4q7 2 14-4"] }} transition={{ duration: 0.5, repeat: Infinity, repeatType: "mirror" }} />
        <motion.path d="M50 10q6-7 12 0q6-7 12 0" animate={{ d: ["M50 10q6-7 12 0q6-7 12 0", "M50 7q6 5 12 3q6 2 12-3"] }} transition={{ duration: 0.45, repeat: Infinity, repeatType: "mirror", delay: 0.2 }} />
        <motion.path d="M38 32q5-6 10 0q5-6 10 0" animate={{ d: ["M38 32q5-6 10 0q5-6 10 0", "M38 29q5 4 10 3q5 1 10-3"] }} transition={{ duration: 0.5, repeat: Infinity, repeatType: "mirror", delay: 0.1 }} />
      </svg>
    </motion.div>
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
