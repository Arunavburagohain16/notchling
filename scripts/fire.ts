// npm run fire -- <state|HookEvent> [--session id]   Sends a fake hook payload to the running buddy.
import { SAMPLES } from './samples.ts';

const ALIASES: Record<string, string> = {
  working: 'typing', failed: 'error',   // the states' names, for npm run fire -- <state>
  UserPromptSubmit: 'listening', PreToolUse: 'typing', PostToolUseFailure: 'error', PermissionRequest: 'needs_attention',
  Notification: 'needs_attention', Stop: 'done', StopFailure: 'failed_turn', SubagentStart: 'subagent_start', SubagentStop: 'subagent_stop',
};

const [name = '', ...rest] = process.argv.slice(2);
const sample = SAMPLES[ALIASES[name] ?? name];
if (!sample) {
  console.error(`usage: npm run fire -- <${Object.keys(SAMPLES).join('|')}|HookEventName> [--session id]`);
  process.exit(1);
}
const si = rest.indexOf('--session');
const body = { session_id: si >= 0 ? rest[si + 1] : 'fire-session', ...sample };
if (name === 'Notification') Object.assign(body, { hook_event_name: 'Notification', message: 'Claude needs your permission' });

const port = process.env.BOB_PORT ?? 4848;
try {
  const r = await fetch(`http://127.0.0.1:${port}/event`, { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(1000) });
  console.log(`${body.hook_event_name} -> ${r.status} ${await r.text()}`);
} catch {
  console.error(`Bob isn't running on port ${port} (npm run dev)`);
  process.exit(1);
}
