import type { State } from '../server/events';
import type { Pose } from './pose';

export const FADE = 0.25;        // cross-fade, s
const SIT_FADE = 0.7;            // sitting down / getting up (running, sit) takes longer
export const MIN_SHOW = 1.2;     // every state stays at least this long, so bursts don't jitter
export const IDLE_AFTER = 20;    // no events for this long -> idle
export const SLEEP_AFTER = 300;  // ...and this long -> he yawns and dozes off
const MAX_QUEUE = 2;             // older pending states are stale; drop them rather than lag behind

const WORK = 1;
export const PRIORITY: Record<State, number> = {
  idle: 0, sleep: 0, sit: 0, worried: 0, hot: 0, bop: 0, // resting moods: give way to anything
  meeting: 2, drink: 2, stretch: 2, yawn: 2,
  listening: WORK, reading: WORK, typing: WORK, running: WORK, thinking: WORK,
  done: 2, dance: 2, error: 3, failed_turn: 3, needs_attention: 4,
};
// One-shot states return to idle after this long; the rest hold until the next event.
export const ONE_SHOT: Partial<Record<State, number>> = {
  done: 2.6, error: 2.8, failed_turn: 2.4, dance: 8, meeting: 3, drink: 3.2, stretch: 4, yawn: 3.4,
};

/** Picks which state shows when: min display time, repeat collapsing, priorities, idle timeout. */
export class AnimationController {
  current: State = 'idle';
  base: State = 'idle';            // what "idle" means right now (ambient mood: sitting, bopping, ...)
  since = 0;                       // when current started
  prev: State = 'idle';
  prevSince = 0;
  private queue: State[] = [];
  private lastEvent = 0;

  push(state: State, now: number) {
    this.lastEvent = now;
    if (state === (this.queue.at(-1) ?? this.current)) return; // five Reads in a row = one reading
    this.queue.push(state);
    if (this.queue.length > MAX_QUEUE) this.queue.shift();
  }

  /** New resting mood; shows at once if he's resting, else after the current state is over. */
  setBase(state: State, now: number) {
    if (state === this.base) return;
    const resting = this.current === this.base || this.current === 'sleep';
    this.base = state;
    if (resting && !this.queue.length) this.enter(state, now);
  }

  update(now: number) {
    const shown = now - this.since;
    if (this.queue.length) {
      if (shown < MIN_SHOW && PRIORITY[this.current] > 0) return; // idle and sleep give way at once
      // Highest priority first (oldest among equals); anything queued before it is stale.
      let best = 0;
      this.queue.forEach((s, i) => { if (PRIORITY[s] > PRIORITY[this.queue[best]]) best = i; });
      this.enter(this.queue[best], now);
      this.queue.splice(0, best + 1);
      return;
    }
    const oneShot = ONE_SHOT[this.current];
    if (oneShot ? shown >= oneShot
      : this.current !== this.base && this.current !== 'sleep' && this.current !== 'needs_attention' && now - this.lastEvent >= IDLE_AFTER) this.enter(this.base, now);
    else if (this.current === 'idle' && this.base === 'idle' && now - this.lastEvent >= SLEEP_AFTER) this.enter('sleep', now);
  }

  /** 0..1 weight of the current state against prev. */
  fade(now: number) {
    const seated = (s: State) => s === 'running' || s === 'sit';
    const d = seated(this.current) !== seated(this.prev) ? SIT_FADE : FADE;
    return Math.min(1, (now - this.since) / d);
  }

  private enter(state: State, now: number) {
    this.prev = this.current;
    this.prevSince = this.since;
    this.current = state;
    this.since = now;
  }
}

const lerp = (a: number, b: number, w: number) => a + (b - a) * w;

export function blendPose(a: Pose, b: Pose, w: number): Pose {
  const out: Pose = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[k] ?? [0, 0, 0], y = b[k] ?? [0, 0, 0];
    out[k] = [lerp(x[0], y[0], w), lerp(x[1], y[1], w), lerp(x[2], y[2], w), lerp(x[3] ?? 0, y[3] ?? 0, w)];
  }
  return out;
}

export function blendFace(a: Record<string, number>, b: Record<string, number>, w: number) {
  const out: Record<string, number> = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) out[k] = lerp(a[k] ?? 0, b[k] ?? 0, w);
  return out;
}
