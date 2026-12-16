import { afterEach, expect, it, vi } from 'vitest';
import { asTools, complete, setProvider } from '../server/llm.ts';

afterEach(() => { vi.unstubAllGlobals(); setProvider('claude'); });

it('sends the chat format and reads tool calls back', async () => {
  setProvider('local');
  const fetch = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: '<think>hm</think>On it.',
    tool_calls: [{ id: 'c1', type: 'function', function: { name: 'left_click', arguments: '{"coordinate":[10,20]}' } }] } }] })));
  vi.stubGlobal('fetch', fetch);
  const tools = asTools([{ name: 'left_click', description: 'Click', input_schema: { type: 'object', properties: {}, additionalProperties: false } }]);
  const r = await complete({ model: 'm', system: 'sys', messages: [{ role: 'user', content: 'hi' }], tools });
  expect(r.text).toBe('On it.');
  expect(r.calls).toEqual([{ id: 'c1', name: 'left_click', input: { coordinate: [10, 20] } }]);
  const [url, init] = fetch.mock.calls[0] as unknown as [URL, RequestInit];
  expect(String(url)).toBe('http://localhost:11434/v1/chat/completions');
  const body = JSON.parse(String(init.body));
  expect(body.messages[0]).toEqual({ role: 'system', content: 'sys' });
  expect(body.tools[0].function.parameters).not.toHaveProperty('additionalProperties');
});

it('says plainly when the local model is not running', async () => {
  setProvider('local');
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('fetch failed'); }));
  await expect(complete({ system: '', messages: [] })).rejects.toThrow(/Is Ollama/);
});
