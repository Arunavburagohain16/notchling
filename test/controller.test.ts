import { describe, expect, it } from 'vitest';
import { AnimationController, IDLE_AFTER, MIN_SHOW, ONE_SHOT, SLEEP_AFTER, blendPose } from '../web/controller';

describe('AnimationController', () => {
  it('collapses repeats and holds each state for the minimum time', () => {
    const a = new AnimationController();
    for (let i = 0; i < 5; i++) a.push('listening', 0.01 * i); // five in a row = one
    a.push('working', 0.1);
    a.update(0.1);
    expect(a.current).toBe('listening');
    a.update(0.1 + MIN_SHOW / 2);
    expect(a.current).toBe('listening');            // min display time not up yet
    a.update(0.2 + MIN_SHOW);
    expect(a.current).toBe('working');
  });

  it('jumps to the highest-priority pending state and drops the stale ones before it', () => {
    const a = new AnimationController();
    a.push('working', 0);
    a.update(0);
    a.push('listening', 0.1);
    a.push('needs_attention', 0.2);
    a.update(MIN_SHOW);
    expect(a.current).toBe('needs_attention');
    a.update(MIN_SHOW * 3);
    expect(a.current).toBe('needs_attention');    // listening was stale, nothing left queued
  });

  it('returns to idle after one-shots and after a quiet spell, but keeps waving', () => {
    const a = new AnimationController();
    a.push('done', 0);
    a.update(0);
    a.update(ONE_SHOT.done! + 0.01);
    expect(a.current).toBe('idle');

    a.push('working', 10);
    a.update(10);
    a.update(10 + IDLE_AFTER - 1);
    expect(a.current).toBe('working');
    a.update(10 + IDLE_AFTER);
    expect(a.current).toBe('idle');

    a.push('needs_attention', 100);
    a.update(100);
    a.update(100 + IDLE_AFTER * 5);
    expect(a.current).toBe('needs_attention');
  });

  it('dozes off after a long quiet spell and wakes on the next event', () => {
    const a = new AnimationController();
    a.push('done', 0);
    a.update(0);
    a.update(SLEEP_AFTER - 1);
    expect(a.current).toBe('idle');
    a.update(SLEEP_AFTER);
    expect(a.current).toBe('sleep');
    a.push('listening', SLEEP_AFTER + 0.1);
    a.update(SLEEP_AFTER + 0.1);                  // no minimum display time: wakes at once
    expect(a.current).toBe('listening');
  });


  it('cross-fades poses', () => {
    expect(blendPose({ head: [0, 0, 0] }, { head: [1, 0, 0, 2] }, 0.5)).toEqual({ head: [0.5, 0, 0, 1] });
  });
});
