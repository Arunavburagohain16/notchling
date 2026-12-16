// npm run demo   Cycles through every state with sample bubbles every 3 s, ending with the dance (for screen recordings).
import { DEMO_ORDER as ORDER, SAMPLES, demoHold } from './samples.ts';

const port = process.env.BOB_PORT ?? 4848;

for (let i = 0; ; i = (i + 1) % ORDER.length) {
  const body = { session_id: 'demo', ...SAMPLES[ORDER[i]] };
  try {
    await fetch(`http://127.0.0.1:${port}/event`, { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(1000) });
    console.log(ORDER[i]);
  } catch {
    console.error(`Bob isn't running on port ${port} (npm run dev)`);
    process.exit(1);
  }
  await new Promise((r) => setTimeout(r, demoHold(ORDER[i])));
}
