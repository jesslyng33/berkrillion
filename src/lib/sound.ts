"use client";

/** Zero-dependency Web Audio synthesizer. Every sound is generated, none are sampled. */

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;

type WindowWithWebkit = Window & { webkitAudioContext?: typeof AudioContext };

function audio(): { ctx: AudioContext; out: GainNode } | null {
  if (muted || typeof window === "undefined") return null;
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as WindowWithWebkit).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
  }
  if (ctx.state === "suspended") void ctx.resume();
  return master ? { ctx, out: master } : null;
}

export function setMuted(next: boolean): void {
  muted = next;
}

interface ToneOpts {
  freq: number;
  start?: number;
  dur: number;
  gain: number;
  type?: OscillatorType;
  attack?: number;
  slideTo?: number;
}

function tone(a: { ctx: AudioContext; out: GainNode }, o: ToneOpts): void {
  const t0 = a.ctx.currentTime + (o.start ?? 0);
  const osc = a.ctx.createOscillator();
  const g = a.ctx.createGain();
  osc.type = o.type ?? "sine";
  osc.frequency.setValueAtTime(o.freq, t0);
  if (o.slideTo) osc.frequency.exponentialRampToValueAtTime(o.slideTo, t0 + o.dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(o.gain, t0 + (o.attack ?? 0.005));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
  osc.connect(g).connect(a.out);
  osc.start(t0);
  osc.stop(t0 + o.dur + 0.02);
}

/** Mechanical key click: a short filtered noise tick plus a tiny body thump. */
export function keyClick(): void {
  const a = audio();
  if (!a) return;
  const len = Math.floor(a.ctx.sampleRate * 0.018);
  const buf = a.ctx.createBuffer(1, len, a.ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const src = a.ctx.createBufferSource();
  src.buffer = buf;
  const bp = a.ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 2400 + Math.random() * 900;
  bp.Q.value = 1.4;
  const g = a.ctx.createGain();
  g.gain.value = 0.28;
  src.connect(bp).connect(g).connect(a.out);
  src.start();
  tone(a, { freq: 150, dur: 0.03, gain: 0.07, type: "triangle" });
}

/** Two-beat lub-dub under five seconds. */
export function heartbeat(): void {
  const a = audio();
  if (!a) return;
  tone(a, { freq: 68, slideTo: 44, dur: 0.13, gain: 0.5 });
  tone(a, { freq: 58, slideTo: 40, start: 0.17, dur: 0.12, gain: 0.34 });
}

export function buzz(): void {
  const a = audio();
  if (!a) return;
  tone(a, { freq: 150, slideTo: 70, dur: 0.32, gain: 0.16, type: "sawtooth" });
  tone(a, { freq: 104, slideTo: 60, dur: 0.32, gain: 0.12, type: "square" });
}

export function tick(): void {
  const a = audio();
  if (!a) return;
  tone(a, { freq: 880, dur: 0.05, gain: 0.08, type: "square" });
}

/** Partials of a cast bell (hum, prime, tierce, quint, nominal...), relative to the strike note. */
const BELL_PARTIALS: [ratio: number, gain: number, decay: number][] = [
  [0.5, 0.5, 3.2],
  [1, 1, 2.6],
  [1.19, 0.55, 2.0],
  [1.5, 0.3, 1.5],
  [2, 0.45, 1.3],
  [2.51, 0.18, 0.9],
  [3.01, 0.12, 0.7],
];

function bell(a: { ctx: AudioContext; out: GainNode }, freq: number, start: number, level: number): void {
  for (const [ratio, gain, decay] of BELL_PARTIALS) {
    tone(a, { freq: freq * ratio, start, dur: decay, gain: gain * level, attack: 0.004 });
  }
}

/** Campanile carillon peal for a 100-point answer. */
export function carillon(): void {
  const a = audio();
  if (!a) return;
  const notes = [392.0, 493.88, 587.33, 783.99, 587.33, 987.77];
  notes.forEach((f, i) => bell(a, f, i * 0.2, 0.085));
}

/** Tier chime: more notes, higher pitch and richer harmonics as rarity climbs. */
export function tierChime(pts: number): void {
  if (pts <= 0) return buzz();
  if (pts >= 100) return carillon();
  const a = audio();
  if (!a) return;
  const scale = [261.63, 329.63, 392.0, 523.25, 659.25, 783.99];
  const count = pts >= 85 ? 5 : pts >= 65 ? 4 : pts >= 35 ? 3 : pts >= 15 ? 2 : 1;
  const base = pts >= 65 ? 1 : 0;
  for (let i = 0; i < count; i++) {
    const f = scale[Math.min(scale.length - 1, base + i)];
    const start = i * 0.085;
    tone(a, { freq: f, start, dur: 0.5, gain: 0.16, type: "triangle" });
    if (pts >= 35) tone(a, { freq: f * 2, start, dur: 0.35, gain: 0.05 });
    if (pts >= 85) tone(a, { freq: f * 3, start, dur: 0.25, gain: 0.025 });
  }
}

export function fanfare(): void {
  const a = audio();
  if (!a) return;
  [392.0, 523.25, 659.25, 783.99].forEach((f, i) =>
    tone(a, { freq: f, start: i * 0.11, dur: 0.4, gain: 0.14, type: "triangle" }),
  );
}
