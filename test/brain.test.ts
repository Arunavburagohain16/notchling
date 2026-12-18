import { describe, expect, it } from 'vitest';
import { describeNow } from '../server/brain';

describe('describeNow', () => {
  const at = new Date('2026-10-30T15:00:00');
  const min = 60_000;

  it('lists the last three sessions active in the past 30 min, with how long ago', () => {
    const note = describeNow([
      { project: 'old', activity: 'reading a.ts', at: at.getTime() - 45 * min },
      { project: 'api', activity: 'running npm test', at: at.getTime() - 20 * min },
      { project: 'web', activity: 'editing Header.tsx', at: at.getTime() - 5 * min },
      { activity: '', at: at.getTime() },
    ], 'idle', at);
    expect(note).not.toContain('old');
    expect(note).toContain('Claude Code in api: running npm test (20 min ago)');
    expect(note).toContain('Claude Code in web: editing Header.tsx (5 min ago)');
    expect(note).toContain('Claude Code in a project: working (just now)');
  });

  it('says when nothing is going on, and names the mood', () => {
    const note = describeNow([], 'away', at);
    expect(note).toContain('No Claude Code activity in the last 30 minutes.');
    expect(note).toContain('away from the keyboard');
    expect(describeNow([], 'idle', at)).not.toContain('Right now');
  });
});
