import { describe, expect, it } from 'vitest';
import { styleFor, tidy } from '../server/dictate';

describe('dictation style', () => {
  it('writes for the app in front', () => {
    expect(styleFor('Mail')).toMatch(/^an email/);
    expect(styleFor('Slack')).toMatch(/^a chat message/);
    expect(styleFor('Claude')).toMatch(/^a prompt/);
    expect(styleFor('Notes')).toMatch(/^plain/);
  });

  it('types nothing for silence, without asking the model', async () => {
    for (const heard of ['', '  ', '[BLANK_AUDIO]', ' you', '(music)']) expect(await tidy(heard, 'Claude')).toBe('');
  });
});
