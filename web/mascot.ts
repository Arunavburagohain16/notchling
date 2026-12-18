import type { State } from '../server/events';
import type { AnimCtx, Procedural } from './animations';
import type { Pose } from './pose';

// Moves for a round plush mascot ("anims": "mascot" in config.json): no fingers, stubby arms and legs,
// a head bone halfway up the body. So the body does the talking: hops, waddles, squishy tilts, little arm flaps.
// Same axes as animations.ts: on a hanging arm -x swings it forward/up, +z lifts the left arm out, -z the right.
// hipsMove is in metres on a body scaled to 1.75 m (his hips sit at ~0.48 m).

const sin = Math.sin, PI = Math.PI;
const smooth = (a: number, b: number, t: number) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
const env = (t: number, a: number, b: number, c = Infinity, d = Infinity) => smooth(a, b, t) * (1 - smooth(c, d, t));
/** A hop: 0 on the ground, 1 at the top, `period` seconds per hop. Sharp at the ground, round in the air. */
const hop = (t: number, period: number) => Math.abs(sin((PI * t) / period));
const k = (ctx: AnimCtx) => (ctx.reduced ? 0.4 : 1);

/** Resting: slow breathing bob, a lazy side-to-side sway, arms hanging slightly out. */
const rest: Procedural = (t, ctx) => {
  const r = k(ctx), sway = sin(t * 0.9) * 0.05 * r, breath = sin(t * 1.7) * 0.006 * r;
  const tilt = Math.max(0, sin(t * 0.7)) ** 10 * 0.14 * r;   // a curious head tilt every ~9 s
  return {
    hipsMove: [0, breath, 0],
    hips: [0, 0, sway * 0.5],
    spine: [breath * 3, 0, -sway * 0.3],
    head: [0.03, sin(t * 0.45) * 0.08 * r, tilt - sway * 0.4],
    lUpperArm: [0, 0, 0.12 + sway * 0.4], rUpperArm: [0, 0, -0.12 + sway * 0.4],
    lForeArm: [0, 0, 0], rForeArm: [0, 0, 0],
  };
};
// His auto-rig puts spine and head bones inside one soft blob, so bending them squashes the fur and the face.
// rigid() moves most of every torso bend onto the hips, which turns the whole body as one piece,
// keeps a little on the bones for life, and caps the arms so the shoulders don't pull the body out of shape.
const TORSO = ['spine', 'chest', 'upperChest', 'neck', 'head'] as const;
const KEEP = 0.2, ARM_MAX = 2.2;
const clamp = (x: number, m: number) => Math.max(-m, Math.min(m, x));
function rigid(p: Pose): Pose {
  const out: Pose = { ...p }, hips = [...(p.hips ?? [0, 0, 0])] as [number, number, number];
  for (const n of TORSO) {
    const r = p[n];
    if (!r) continue;
    for (let i = 0; i < 3; i++) hips[i] += (r[i] ?? 0) * (1 - KEEP) * (n === 'head' || n === 'neck' ? 0.6 : 1);
    out[n] = [(r[0] ?? 0) * KEEP, (r[1] ?? 0) * KEEP, (r[2] ?? 0) * KEEP];
  }
  out.hips = [clamp(hips[0], 0.35), clamp(hips[1], 0.5), clamp(hips[2], 0.3)];
  for (const n of ['lUpperArm', 'rUpperArm'] as const) {
    const r = p[n];
    if (r) out[n] = [clamp(r[0] ?? 0, ARM_MAX), r[1] ?? 0, clamp(r[2] ?? 0, ARM_MAX)];
  }
  // Tipping the hips forward lifts his feet; lean back the legs so they stay planted.
  for (const n of ['lUpperLeg', 'rUpperLeg'] as const) {
    const r = out[n] ?? [0, 0, 0];
    if (!(Math.abs(r[0] ?? 0) > 1)) out[n] = [(r[0] ?? 0) - out.hips[0], r[1] ?? 0, (r[2] ?? 0) - out.hips[2]];
  }
  return out;
}
const over = (t: number, ctx: AnimCtx, p: Pose): Pose => {
  const base = rest(t, ctx);
  if (!ctx.reduced) return rigid({ ...base, ...p });
  return rigid({ ...base, ...Object.fromEntries(Object.entries(p).map(([n, v]) => [n, v!.map((x) => (x ?? 0) * 0.5)])) } as Pose);
};
/** One arm up and waving: side 1 = his left, -1 = his right. */
const wave = (side: 1 | -1, t: number, speed = 9): Pose => {
  const w = sin(t * speed) * 0.35;
  return side === 1
    ? { lUpperArm: [-0.4, 0, 2.3 + w], lForeArm: [0, 0, 0.3 + w * 0.6] }
    : { rUpperArm: [-0.4, 0, -2.3 - w], rForeArm: [0, 0, -0.3 - w * 0.6] };
};
const armsUp = (lift: number, wiggle = 0): Pose => ({
  lUpperArm: [-0.3 * lift, 0, 2.4 * lift + wiggle], rUpperArm: [-0.3 * lift, 0, -2.4 * lift - wiggle],
});

// --- Claude Code states ---

const idle: Procedural = (t, ctx) => rigid(rest(t, ctx));

// Heard you: a little perk-up hop, then leans in with his head tilted, listening.
const listening: Procedural = (t, ctx) => over(t, ctx, {
  hipsMove: [0, t < 0.5 ? hop(t, 0.5) * 0.05 : 0, 0],
  spine: [0.12, 0, 0],
  head: [0.08, 0, 0.18 * smooth(0.4, 0.9, t)],
  lUpperArm: [-0.25, 0, 0.35], rUpperArm: [-0.25, 0, -0.35],
});

// Working (reading, editing, running, thinking): both stubs tapping fast in turn, body bobbing with the rhythm.
const working: Procedural = (t, ctx) => {
  const f = ctx.reduced ? 7 : 13, l = Math.max(0, sin(t * f)), r = Math.max(0, sin(t * f + PI));
  return over(t, ctx, {
    hipsMove: [0, (l + r) * 0.004, 0],
    spine: [0.15, 0, (l - r) * 0.03],
    head: [0.2, sin(t * 0.8) * 0.06, 0],
    lUpperArm: [-1.1 + l * 0.3, 0, 0.25], rUpperArm: [-1.1 + r * 0.3, 0, -0.25],
    lForeArm: [-0.4, 0, 0], rForeArm: [-0.4, 0, 0],
  });
};

// Failed (a tool or the whole turn): a startled jolt and a fast "nope" wobble that dies out, then a slump.
const failed: Procedural = (t, ctx) => {
  const wob = sin(t * 22) * Math.exp(-t * 3) * 0.3;
  return over(t, ctx, {
    hipsMove: [0, t < 0.25 ? hop(t, 0.25) * 0.04 : 0, 0],
    hips: [0, wob, 0],
    spine: [0.15 * smooth(0.6, 1.2, t), 0, 0],
    head: [0.25 * smooth(0.6, 1.2, t), -wob, 0],
    lUpperArm: [0, 0, 0.05], rUpperArm: [0, 0, -0.05],
  });
};

// Needs you: hopping and waving one arm high, every couple of seconds.
const needsAttention: Procedural = (t, ctx) => {
  const p = t % 2.2, h = p < 0.8 ? hop(p, 0.4) : 0;
  return over(t, ctx, {
    hipsMove: [0, h * 0.06, 0],
    spine: [-0.08, 0, 0],
    head: [-0.1, 0, sin(t * 2) * 0.1],
    ...wave(-1, t, 10),
  });
};

// Done: two happy hops, arms flung up, then a proud little wiggle.
const done: Procedural = (t, ctx) => {
  const up = env(t, 0, 0.25, 1.6, 2.2);
  return over(t, ctx, {
    hipsMove: [0, t < 1.2 ? hop(t, 0.6) * 0.08 : 0, 0],
    hips: [0, sin(t * 7) * 0.12 * smooth(1.2, 1.5, t) * (1 - smooth(2.5, 3, t)), 0],
    spine: [-0.1 * up, 0, 0],
    head: [-0.15 * up, 0, sin(t * 7) * 0.08 * smooth(1.2, 1.5, t)],
    ...armsUp(up, sin(t * 12) * 0.15 * up),
  });
};

// Dance: bouncing on the beat, body twisting, arms taking turns in the air.
const dance: Procedural = (t, ctx) => {
  const b = 2.2, s = sin(t * PI * b);
  return over(t, ctx, {
    hipsMove: [s * 0.03, hop(t, 1 / b) * 0.05, 0],
    hips: [0, s * 0.3, s * 0.1],
    head: [0, -s * 0.2, s * 0.15],
    lUpperArm: [-0.3, 0, 1.2 + 1.1 * Math.max(0, s)], rUpperArm: [-0.3, 0, -1.2 - 1.1 * Math.max(0, -s)],
    lUpperLeg: [0, 0, -s * 0.15], rUpperLeg: [0, 0, -s * 0.15],
  });
};

// --- Ambient ---

// Sleep: plops down onto his bottom (measured: 0.07 m down sits him on the floor), head nodding forward, slow deep breaths.
const plop = (t: number, ctx: AnimCtx, drop = 0.07): Pose => ({
  hipsMove: [0, -drop * smooth(0, 0.6, t) + sin(t * 1.1) * 0.006 * k(ctx), 0],
  lUpperLeg: [-1.4, 0, 0.15], rUpperLeg: [-1.4, 0, -0.15],   // stubby legs out in front
  lLowerLeg: [0, 0, 0], rLowerLeg: [0, 0, 0],
});
const sleep: Procedural = (t, ctx) => over(t, ctx, {
  ...plop(t, ctx),
  spine: [0.2, 0, sin(t * 0.4) * 0.04],
  head: [0.4 + sin(t * 1.1) * 0.05, 0, 0.15],
  lUpperArm: [0, 0, 0.3], rUpperArm: [0, 0, -0.3],
});

export const MASCOT_ANIMS: Record<State, Procedural> = {
  idle, sleep, listening, working, needs_attention: needsAttention, done, failed, dance,
};
