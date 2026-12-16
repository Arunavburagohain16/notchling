import type { State } from '../server/events';
import type { Pose } from './pose';

export interface AnimCtx { reduced: boolean }
export type Procedural = (t: number, ctx: AnimCtx) => Pose;

// Pose cheat sheet (see pose.ts): on a hanging arm -x swings it forward/up; +z lifts the left arm
// out to the side, -z the right. On a forward-pointing forearm, -y swings the left one inward, +y the right.
// +x on the head nods down; +y turns it to his left. Fingers use hand shapes (below), not raw angles.

const sin = Math.sin;
const smooth = (a: number, b: number, t: number) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
/** 0 -> 1 over [a, b], holds, 1 -> 0 over [c, d]. */
const env = (t: number, a: number, b: number, c = Infinity, d = Infinity) => smooth(a, b, t) * (1 - smooth(c, d, t));
const FINGER = /(Thumb|Index|Middle|Ring|Pinky)\d$/;
/** Scales body moves (reduced motion); hand shapes stay whole so a fist is still a fist. */
const scale = (p: Pose, k: number): Pose =>
  Object.fromEntries(Object.entries(p).map(([n, r]) => [n, FINGER.test(n) ? r : r!.map((x) => (x ?? 0) * k)])) as Pose;

// Hand shapes, as finger rotations in the hand's own frame (pose.ts): +x curls a finger into the palm.
// [index1, index2 (index3 = 0.8 of it), thumb1, thumb2 = thumb3]. The left thumb's sideways (z) axis is mirrored.
// Middle/ring/pinky get the index values, so full-finger rigs close the whole hand (Mixamo "mitten" rigs have only index).
type V3 = [number, number, number];
const SHAPES = {
  open: [0.05, 0.05, [0, 0, -0.25], [0, 0, 0]],
  relaxed: [0.3, 0.35, [0.1, 0, 0.1], [0.2, 0, 0]],
  fist: [1.5, 1.6, [0.3, 0, 0.3], [0.7, 0, 0]],
  thumbsUp: [1.5, 1.6, [0, 0, -0.2], [0, 0, 0]],
} satisfies Record<string, [number, number, V3, V3]>;
type Shape = keyof typeof SHAPES;
const lerp3 = (a: V3, b: V3, w: number): V3 => [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, a[2] + (b[2] - a[2]) * w];

/** Hand shape `a`, blended toward `b` by w (0..1). */
function hand(side: 'l' | 'r', a: Shape, b: Shape = a, w = 0): Pose {
  const [i1a, i2a, t1a, t2a] = SHAPES[a], [i1b, i2b, t1b, t2b] = SHAPES[b];
  const i1 = i1a + (i1b - i1a) * w, i2 = i2a + (i2b - i2a) * w;
  const t1 = lerp3(t1a, t1b, w), t2 = lerp3(t2a, t2b, w);
  if (side === 'l') t1[2] = -t1[2];
  const p: Pose = { [`${side}Thumb1`]: t1, [`${side}Thumb2`]: t2, [`${side}Thumb3`]: t2 };
  for (const f of ['Index', 'Middle', 'Ring', 'Pinky']) Object.assign(p, { [`${side}${f}1`]: [i1, 0, 0], [`${side}${f}2`]: [i2, 0, 0], [`${side}${f}3`]: [i2 * 0.8, 0, 0] });
  return p;
}
const hands = (a: Shape, b: Shape = a, w = 0): Pose => ({ ...hand('l', a, b, w), ...hand('r', a, b, w) });

/** Breathing stance with arms hanging; the base every other state is tuned against. */
const stand: Procedural = (t, { reduced }) => {
  const k = reduced ? 0.5 : 1;
  const breath = sin(t * 1.6) * 0.012 * k;           // ~15 breaths/min
  // Weight shift: ease between sides every ~6 s.
  const shift = Math.tanh(sin((t * Math.PI) / 6) * 3) * 0.035 * k;
  // Occasional head tilt: a short bump every ~7.5 s.
  const tilt = Math.max(0, sin(t * 0.84)) ** 12 * 0.12 * k;
  const sway = sin(t * 0.5) * 0.03 * k;
  return {
    hips: [0, 0, shift],
    lUpperLeg: [0, 0, -shift],
    rUpperLeg: [0, 0, -shift],
    spine: [breath, 0, -shift * 0.6],
    upperChest: [breath * 1.5, 0, -shift * 0.3],
    neck: [0, sway * 0.5, 0],
    head: [0.04 + breath, sway, tilt],
    lShoulder: [0, 0, breath * 0.6],
    rShoulder: [0, 0, -breath * 0.6],
    lUpperArm: [0.05 + breath, 0, 0],
    rUpperArm: [0.05 + breath, 0, 0],
    lForeArm: [0, -0.9, 0],   // twist palms toward the thighs
    rForeArm: [0, 0.9, 0],
    ...hands('relaxed'), // not flat
  };
};

/** Breathing stance underneath, state overrides on top, scaled down for reduced motion. */
const over = (t: number, ctx: AnimCtx, p: Pose): Pose => ({ ...stand(t, ctx), ...(ctx.reduced ? scale(p, 0.6) : p) });

// Normal state: hands in his front trouser pockets.
export const idle: Procedural = (t, ctx) => over(t, ctx, {
  lUpperArm: [0.2, 0, 0.05], rUpperArm: [0.2, 0, -0.05],     // elbows back
  lForeArm: [-0.55, -0.7, 0], rForeArm: [-0.55, 0.7, 0],     // forearms forward and in, onto the hip
  lHand: [0.7, 0, 0], rHand: [0.7, 0, 0],                    // wrists bent down into the pocket
  ...hands('relaxed', 'fist', 0.5),
});

const listening: Procedural = (t, ctx) => {
  const nod = t < 1.1 ? sin((Math.PI * t) / 0.55) ** 2 * 0.14 : 0; // two quick nods
  return over(t, ctx, { chest: [0.1, 0, 0], head: [0.04 + nod, 0, 0] });
};

const reading: Procedural = (t, ctx) => over(t, ctx, {
  neck: [0.12, 0, 0],
  head: [0.3, sin(t * 0.9) * 0.22, 0],
});

const typing: Procedural = (t, ctx) => {
  const r = ctx.reduced ? 0.5 : 1, f = 11 * (ctx.reduced ? 0.6 : 1);
  const tapL = Math.max(0, sin(t * f)) * r, tapR = Math.max(0, sin(t * f + Math.PI)) * r;
  return over(t, ctx, {
    chest: [0.06, 0, 0],
    head: [0.22, sin(t * 0.7) * 0.05, 0],
    lUpperArm: [-0.35, 0, -0.12], rUpperArm: [-0.35, 0, 0.12],
    lForeArm: [-1.25, -0.12, 0, 1.4], rForeArm: [-1.25, 0.12, 0, -1.4],
    lHand: [-1 + tapL * 0.2, 0, 1.4], rHand: [-1 + tapR * 0.2, 0, -1.4], // palms down, wrists level
    ...hand('l', 'relaxed', 'fist', tapL * 0.35), ...hand('r', 'relaxed', 'fist', tapR * 0.35), // finger presses
  });
};

/** Seated (no chair is drawn): hips down and back, thighs level, shins down. */
const SEAT = { drop: 0.37, back: 0.37 };
const seated = (rFoot = 0): Pose => ({
  hipsMove: [0, -SEAT.drop, -SEAT.back],
  hips: [0, 0, 0],
  lUpperLeg: [-1.5, 0, 0.08], rUpperLeg: [-1.5, 0, -0.08],
  lLowerLeg: [1.45, 0, 0], rLowerLeg: [1.45, 0, 0],
  lFoot: [0.05, 0, 0], rFoot: [0.05 + rFoot, 0, 0],
});

// Leaning back in the chair with his hands behind his head, one foot idly bobbing.
const running: Procedural = (t, ctx) => {
  const bob = ctx.reduced ? 0 : sin(t * 2.2) * 0.12;
  return over(t, ctx, {
    ...seated(bob),
    spine: [-0.3, 0, 0], upperChest: [-0.05, 0, 0],             // back against the backrest
    neck: [0.05, 0, 0], head: [0.02, sin(t * 0.5) * 0.08, 0],
    lUpperArm: [-0.7, 0, 2.5], rUpperArm: [-0.7, 0, -2.5],     // elbows out and up (-x tips a raised arm back)
    lForeArm: [-0.2, 0, 1.5], rForeArm: [-0.2, 0, -1.5],       // hands laced behind the head
    ...hands('relaxed'),
  });
};

const thinking: Procedural = (t, ctx) => over(t, ctx, {
  head: [-0.1, 0.1, 0.12 + sin(t * 0.6) * 0.04],
  rUpperArm: [-0.4, 0, 0.25],
  rForeArm: [-2.05, 0.5, 0],
  rHand: [-0.35, 0, 0],
  ...hand('r', 'relaxed', 'fist', 0.7), // chin on the knuckles
  lUpperArm: [-0.2, 0, -0.1], lForeArm: [-1.2, -0.7, 0],     // supporting the right elbow
});

const error: Procedural = (t, ctx) => {
  const up = env(t, 0, 0.45, 2.2, 2.7);
  const shake = env(t, 1.0, 1.2, 1.9, 2.1) * sin(t * 13) * 0.2;
  return over(t, ctx, {
    chest: [0.12 * up, 0, 0],
    head: [0.35 * up, shake, 0],
    rUpperArm: [-0.85 * up, 0, 0.3 * up],
    rForeArm: [-2.45 * up, 0.5 * up, 0.9 * (1 - up)],
    rHand: [-0.3 * up, 0, 0],
    ...hand('r', 'relaxed', 'open', up), // palm on the forehead
  });
};

const needsAttention: Procedural = (t, ctx) => {
  const up = smooth(0, 0.35, t), wave = sin(t * 7) * (ctx.reduced ? 0.2 : 0.4);
  return over(t, ctx, {
    head: [-0.04, -0.1, -0.06],
    rUpperArm: [-0.25 * up, 0, -1.1 * up],
    rForeArm: [0, 0.9 * (1 - up), (-1.75 + wave) * up],
    ...hand('r', 'open'),
  });
};

const done: Procedural = (t, ctx) => {
  const up = env(t, 0, 0.3, 1.1, 1.5);              // victory
  const thumb = env(t, 1.3, 1.6, 2.2, 2.6);         // then a thumbs-up
  const nod = env(t, 1.4, 1.6, 1.9, 2.1) * 0.18;
  return over(t, ctx, {
    head: [0.04 + nod - 0.1 * up, 0, 0],
    lUpperArm: [-0.2 * up, 0, 2.6 * up], rUpperArm: [-0.2 * up - 0.4 * thumb, 0, -2.6 * up],
    lForeArm: [0, -0.9 * (1 - up), 0.3 * up], rForeArm: [-1.4 * thumb, 0.9 * (1 - up) + 0.4 * thumb, -0.3 * up],
    // Victory fists, then the thumbs-up; relaxed before and after.
    ...hand('l', 'relaxed', 'fist', up), ...(t < 1.4 ? hand('r', 'relaxed', 'fist', up) : hand('r', 'relaxed', 'thumbsUp', thumb)),
  });
};

const failedTurn: Procedural = (t, ctx) => {
  const s = env(t, 0, 0.4, 1.6, 2.2);
  return over(t, ctx, {
    head: [0.04, 0, 0.15 * s],
    lShoulder: [0, 0, 0.22 * s], rShoulder: [0, 0, -0.22 * s],
    lUpperArm: [-0.15 * s, 0, 0.08 * s], rUpperArm: [-0.15 * s, 0, -0.08 * s],
    lForeArm: [-1.35 * s, -0.9 * (1 - s) + 0.2 * s, 0], rForeArm: [-1.35 * s, 0.9 * (1 - s) - 0.2 * s, 0], // palms up
    ...hands('relaxed', 'open', s),
  });
};

// A goofy dance: 8 s at 120 bpm. Knees bounce on every beat while the fists-up
// side-to-side bop swings both arms together, while his body turns left and right, never showing his back.
const dance: Procedural = (t, ctx) => {
  const beat = 2 * Math.PI * 2 * t;                       // 2 beats per second
  const b = ctx.reduced ? 0 : (1 - Math.cos(beat)) / 2;   // knee dip, 0..1 per beat (no bounce if reduced)
  const swing = sin(beat / 2);                            // one side per beat
  // ±57° turn, one left-right cycle every 2 s (4 beats), faded in and out so he starts and ends facing front. None if reduced.
  const spin = ctx.reduced ? 0 : -sin(Math.PI * t) * env(t, 0, 0.5, 7.5, 8);
  return over(t, ctx, {
    hipsMove: [0, -0.075 * b, 0],                          // drop matches the knee bend, so feet stay planted
    hips: [0, spin, 0.06 * swing],
    lUpperLeg: [-0.45 * b, 0, -0.06 * swing], rUpperLeg: [-0.45 * b, 0, -0.06 * swing],
    lLowerLeg: [0.9 * b, 0, 0], rLowerLeg: [0.9 * b, 0, 0],
    lFoot: [-0.45 * b, 0, 0], rFoot: [-0.45 * b, 0, 0],
    spine: [0.04, 0, -0.04 * swing],
    upperChest: [0.03, 0.22 * swing, 0],
    head: [0.08 * b, -0.18 * swing, 0.08 * swing],
    // Fists up at chest height.
    lUpperArm: [-0.5, 0, 0.3 + 0.12 * swing], rUpperArm: [-0.5, 0, -0.3 + 0.12 * swing],
    lForeArm: [-1.9, -0.75, 0], rForeArm: [-1.9, 0.75, 0],
    ...hands('fist'),
  });
};

// Five quiet minutes: a big stretch-and-yawn, then he nods off standing, chin on his chest,
// breathing slow, with a little head jerk now and then as if catching himself.
const YAWN = [0.3, 1.2, 2.4, 3.4] as const, DOZE = [3.2, 5] as const;
const sleep: Procedural = (t, ctx) => {
  const y = env(t, ...YAWN), d = smooth(...DOZE, t);
  const breath = sin(t * 0.9) * 0.02 * d;                         // slower than awake
  const jerk = ctx.reduced ? 0 : Math.max(0, sin(t * 0.7 + 1)) ** 30 * 0.25 * d;
  return over(t, ctx, {
    spine: [-0.08 * y + 0.05 * d + breath, 0, 0], upperChest: [-0.1 * y + 0.08 * d + breath * 1.5, 0, 0],
    neck: [0.15 * d, 0, 0],
    head: [-0.3 * y + (0.45 - jerk) * d, 0, 0.1 * d],               // tips back to yawn, then drops and lolls
    lShoulder: [0, 0, -0.06 * d], rShoulder: [0, 0, 0.06 * d],      // slumped
    lUpperArm: [0.05 - 0.2 * y, 0, 2.7 * y], rUpperArm: [0.05 - 0.2 * y, 0, -2.7 * y], // arms up for the stretch
    lForeArm: [0, -0.9 * (1 - y), 0.4 * y], rForeArm: [0, 0.9 * (1 - y), -0.4 * y],
    ...hands('relaxed', 'fist', y * 0.8),
  });
};

// --- Ambient (server/ambient.ts): resting moods that replace idle, and short reminders. ---

// You've stepped away: he takes a seat, hands on his thighs, looking around now and then.
const sit: Procedural = (t, ctx) => over(t, ctx, {
  ...seated(),
  spine: [0.08, 0, 0], neck: [0.05, 0, 0],
  head: [0.1, sin(t * 0.35) * 0.3, 0],
  lUpperArm: [-0.45, 0, 0.12], rUpperArm: [-0.45, 0, -0.12],
  lForeArm: [-0.75, -0.9, 0], rForeArm: [-0.75, 0.9, 0],
  lHand: [0.35, 0, 0], rHand: [0.35, 0, 0],
});

// Battery under 10%: wringing his hands, glancing around.
const worried: Procedural = (t, ctx) => {
  const rub = sin(t * 5) * 0.12;
  return over(t, ctx, {
    chest: [0.05, 0, 0],
    head: [0.12, sin(t * 0.9) * 0.2, 0],
    lShoulder: [0, 0, 0.1], rShoulder: [0, 0, -0.1],             // shoulders up
    lUpperArm: [-0.25, 0, -0.15], rUpperArm: [-0.25, 0, 0.15],
    lForeArm: [-1.3, -0.75 + rub, 0], rForeArm: [-1.3, 0.75 + rub, 0],
    ...hands('relaxed', 'fist', 0.4),
  });
};

// CPU busy: fanning his face with one hand.
const hot: Procedural = (t, ctx) => {
  const fan = sin(t * (ctx.reduced ? 5 : 10)) * 0.35;
  return over(t, ctx, {
    head: [-0.08, 0.15, 0.05],
    rUpperArm: [-0.7, 0, -0.1],                                  // hand just off his cheek
    rForeArm: [-1.85, 0.8, fan],
    rHand: [0, 0, fan],
    ...hand('r', 'open'),
  });
};

// Music on: nodding along with a little knee bounce (~108 bpm; he can't hear the actual tempo).
const bop: Procedural = (t, ctx) => {
  const beat = 2 * Math.PI * 1.8 * t, k = ctx.reduced ? 0.4 : 1;
  const dip = ((1 - Math.cos(beat)) / 2) * k, sway = sin(beat / 2) * k;
  return over(t, ctx, {
    hipsMove: [0, -0.02 * dip, 0],
    hips: [0, 0, 0.03 * sway],
    lUpperLeg: [-0.12 * dip, 0, 0], rUpperLeg: [-0.12 * dip, 0, 0],
    lLowerLeg: [0.24 * dip, 0, 0], rLowerLeg: [0.24 * dip, 0, 0],
    lFoot: [-0.12 * dip, 0, 0], rFoot: [-0.12 * dip, 0, 0],
    upperChest: [0, 0.06 * sway, 0],
    head: [0.04 + 0.14 * dip, 0.08 * sway, 0.05 * sway],
  });
};

// A meeting in 5: lifts his left wrist, looks at the watch, taps it twice.
const meeting: Procedural = (t, ctx) => {
  const up = env(t, 0, 0.4, 2.5, 3);
  const tap = env(t, 0.9, 1.0, 1.1, 1.2) + env(t, 1.4, 1.5, 1.6, 1.7);
  return over(t, ctx, {
    head: [0.35 * up, 0.3 * up, 0],
    lUpperArm: [-0.4 * up, 0, -0.1 * up], lForeArm: [-1.5 * up, -0.9 * (1 - up) - 0.6 * up, 0],
    lHand: [0, 0, 0.6 * up],                                     // watch face up
    rUpperArm: [-0.2 * up, 0, 0.05 * up], rForeArm: [-1.2 * up - 0.3 * tap, 0.9 * (1 - up) + 0.3 * up + 0.3 * tap, 0], // reaches in to tap
    ...hand('l', 'relaxed', 'fist', up * 0.6), ...hand('r', 'relaxed'),
  });
};

// Water break: an imaginary glass to his lips, head back for the sip.
const drink: Procedural = (t, ctx) => {
  const up = env(t, 0, 0.5, 2.5, 3.1), sip = env(t, 0.7, 1.1, 1.9, 2.3);
  return over(t, ctx, {
    head: [0.04 - 0.3 * sip, 0, 0],
    rUpperArm: [-0.45 * up, 0, 0.25 * up],
    rForeArm: [-2.1 * up, 0.9 * (1 - up) + 0.5 * up, 0],
    rHand: [(-0.35 - 0.4 * sip) * up, 0, 0],                     // tip the glass
    ...hand('r', 'relaxed', 'fist', 0.55 * up),
  });
};

// Pomodoro break: arms overhead, a lean to each side.
const stretch: Procedural = (t, ctx) => {
  const up = env(t, 0, 0.6, 3.3, 4), lean = sin(Math.PI * smooth(1, 3.2, t) * 2) * 0.18 * up;
  return over(t, ctx, {
    spine: [-0.05 * up, 0, lean], upperChest: [-0.05 * up, 0, lean * 0.6],
    head: [-0.15 * up, 0, lean * 0.5],
    lUpperArm: [-0.15 * up, 0, 2.85 * up], rUpperArm: [-0.15 * up, 0, -2.85 * up],
    lForeArm: [0, -0.9 * (1 - up), 0.6 * up], rForeArm: [0, 0.9 * (1 - up), -0.6 * up],
    ...hands('relaxed', 'open', up),
  });
};

// After midnight: a big yawn behind his hand.
const yawn: Procedural = (t, ctx) => {
  const up = env(t, 0.2, 0.7, 2.6, 3.3);
  return over(t, ctx, {
    head: [-0.2 * up, 0, 0.06 * up],
    rUpperArm: [-0.4 * up, 0, 0.25 * up],
    rForeArm: [-2.2 * up, 0.9 * (1 - up) + 0.55 * up, 0],
    rHand: [-0.1 * up, 0, 0],
    ...hand('r', 'relaxed', 'open', up),
  });
};

/** Faces that change over the state (the rest are fixed, in FACES). */
export const FACE_FN: Partial<Record<State, (t: number) => Record<string, number>>> = {
  // Jaw wide and eyes screwed up for the yawn, then eyes shut.
  sleep: (t) => { const y = env(t, ...YAWN), d = smooth(...DOZE, t); return { jawDrop: 0.9 * y, squint: 0.8 * y, browUp: 0.3 * y, blink: d }; },
  yawn: (t) => { const y = env(t, 0.3, 0.9, 2.4, 3.2); return { jawDrop: 0.9 * y, squint: 0.8 * y, browUp: 0.3 * y }; },
  drink: (t) => ({ blink: env(t, 0.8, 1.1, 1.8, 2.1) * 0.8 }),
};

export const ANIMS: Record<State, Procedural> = {
  idle, sleep, sit, worried, hot, bop, meeting, drink, stretch, yawn, listening, reading, typing, running, thinking, error, needs_attention: needsAttention, done, failed_turn: failedTurn, dance,
};

// Shape-key mix per state (keys the model lacks are skipped by Face).
export const FACES: Record<State, Record<string, number>> = {
  idle: {},
  sleep: {}, yawn: {}, drink: {},   // time-varying: FACE_FN
  sit: { browUp: 0.1 },
  worried: { browUp: 0.9, frown: 0.7, squint: 0.1 },
  hot: { squint: 0.5, jawDrop: 0.25, browUp: 0.3, frown: 0.2 },
  bop: { smile: 0.6, squint: 0.3 },
  meeting: { browUp: 0.6, jawDrop: 0.1 },
  stretch: { squint: 0.6, smile: 0.3 },
  listening: { smile: 0.35, browUp: 0.3 },
  reading: { browDown: 0.35, squint: 0.15 },
  typing: { browDown: 0.6, squint: 0.2 },
  running: { browDown: 0.4, squint: 0.3 },
  thinking: { smirk: 0.5, browUp: 0.25, squint: 0.2 },
  error: { frown: 0.8, browDown: 0.9 },
  needs_attention: { browUp: 0.9, smile: 0.4, jawDrop: 0.25 },
  done: { smile: 0.9, squint: 0.35, browUp: 0.2 },
  failed_turn: { browUp: 0.8, frown: 0.6 },
  dance: { smile: 1, squint: 0.4, browUp: 0.5, jawDrop: 0.15 },
};

/** Blink every ~4 s (0..1 for the `blink` key). */
export const blink = (t: number) => { const p = (t + 0.6) % 4.3; return p < 0.15 ? sin((Math.PI * p) / 0.15) : 0; };
