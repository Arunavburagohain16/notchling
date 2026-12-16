// The chat brain: persona files from ~/.bob + a short "right now" note + the conversation so far.
// The only outbound call Bob makes, and only once you've given it an API key.
import Anthropic from '@anthropic-ai/sdk';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { BuddyEvent } from './events.ts';
import { TOOLS, useTool } from './hands.ts';

export const HOME = process.env.BOB_HOME ?? path.join(os.homedir(), '.bob');
// ~/.bob/.env holds ANTHROPIC_API_KEY; vars already in the environment win.
try { process.loadEnvFile(path.join(HOME, '.env')); } catch { /* no file: chat says it needs a key */ }
const MODEL = 'claude-haiku-5-5';    // the cheapest Claude: short replies for a speech bubble
const MAX_TURNS = 20;                // ponytail: in-memory history, lost on restart until Phase 3 memory
const RECENT = 30 * 60_000;

export interface Activity { project?: string; activity: string; at: number }

const MOODS: Record<string, string> = {
  sit: 'away from the keyboard', worried: 'battery is low', hot: 'CPU is maxed out',
  typing: 'in a focus block', bop: 'listening to music',
};

/** What's going on right now, for the model: time, mood, the last few Claude Code sessions. */
export function describeNow(sessions: Activity[], mood: string | undefined, at: Date): string {
  const lines = [`Local time: ${at.toLocaleString('en-GB', { weekday: 'long', hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })}`];
  if (mood && MOODS[mood]) lines.push(`Right now he is ${MOODS[mood]}.`);
  const recent = sessions.filter((s) => at.getTime() - s.at < RECENT).slice(-3);
  if (!recent.length) lines.push('No Claude Code activity in the last 30 minutes.');
  for (const s of recent) {
    const mins = Math.round((at.getTime() - s.at) / 60_000);
    lines.push(`Claude Code in ${s.project ?? 'a project'}: ${s.activity || 'working'} (${mins ? `${mins} min ago` : 'just now'})`);
  }
  return lines.join('\n');
}

const read = (name: string) => { try { return fs.readFileSync(path.join(HOME, name), 'utf8').trim(); } catch { return ''; } };

/** Read on every message, so edits to soul.md / me.md apply without a restart. */
function persona(): string {
  return [
    'You are Bob: a small, furry, friendly creature who lives in the notch at the top of their Mac screen and helps them work.',
    'Your replies appear in a small speech bubble beside you: answer in one to four short sentences, plain text, no markdown.',
    'You have hands on their Mac: use_computer does things on screen, look_at_screen shows you the screen. ' +
      'Use them only when asked to do or look at something. Before a task, say in a few words what you are about to do; ' +
      'after it, say what happened. If your hands are not running, say so plainly.',
    read('soul.md') && `# How you are\n${read('soul.md')}`,
    read('me.md') && `# Who you are helping\n${read('me.md')}`,
  ].filter(Boolean).join('\n\n');
}

let client: Anthropic | undefined;
const history: Anthropic.MessageParam[] = [];
let busy = false;

export const isBusy = () => busy;

const MAX_STEPS = 6;   // tool rounds per message; the last round must answer in words

/** Streams a reply, using his hands when asked to do something on the Mac. `report` drives the
 *  character while a task runs. Errors come back as a short sentence for the bubble, never thrown. */
export async function chat(text: string, now: string, onText: (delta: string) => void, report: (ev: BuddyEvent) => void): Promise<void> {
  busy = true;
  try {
    client ??= new Anthropic();
    const user: Anthropic.MessageParam = { role: 'user', content: `<now>\n${now}\n</now>\n\n${text}` };
    const turn: Anthropic.MessageParam[] = [user];
    let said = '';
    for (let step = 1; ; step++) {
      const stream = client.messages.stream({
        model: MODEL,
        max_tokens: 4000,
        output_config: { effort: 'low' },
        tools: TOOLS,
        tool_choice: { type: step < MAX_STEPS ? 'auto' : 'none' },
        system: [{ type: 'text', text: persona(), cache_control: { type: 'ephemeral' } }],
        messages: [...history, ...turn],
      });
      if (said) onText(' ');
      stream.on('text', onText);
      const reply = await stream.finalMessage();
      if (reply.stop_reason === 'refusal') return onText("I'd rather not answer that one.");
      said += reply.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
      if (reply.stop_reason !== 'tool_use') break;
      const calls = reply.content.filter((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use');
      turn.push({ role: 'assistant', content: reply.content },
        { role: 'user', content: await Promise.all(calls.map((c) => useTool(c, report))) });
    }
    // Text only: replaying thinking, tool calls and screenshots would tie the history to this model,
    // forbid trimming it, and keep pictures of your screen in memory.
    history.push(user, { role: 'assistant', content: said || '(done)' });
    if (history.length > MAX_TURNS * 2) history.splice(0, 2);
  } catch (e) {
    onText(explain(e));
  } finally {
    busy = false;
  }
}

function explain(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return 'My API key was rejected. Check ANTHROPIC_API_KEY.';
  if (e instanceof Anthropic.RateLimitError) return "I'm rate-limited. Try me again in a minute.";
  if (e instanceof Anthropic.APIConnectionError) return "I can't reach Anthropic right now.";
  if (e instanceof Anthropic.APIError) return `Something broke on the API side (${e.status}).`;
  if (e instanceof Anthropic.AnthropicError) return 'I need an API key to think: set ANTHROPIC_API_KEY and restart me.';
  console.error('[bob] chat failed:', e);
  return 'Something went wrong. The server log has details.';
}
