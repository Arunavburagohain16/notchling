import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { asParts, complete, models, setProvider } from '../server/llm.ts';
import { chat } from '../server/brain.ts';
import { tidy } from '../server/dictate.ts';
import { decide } from '../server/risk.ts';
import { PLAIN_TOOLS } from '../server/hands.ts';

const request = { system: 'sys', messages: [] };
const fetchMock = vi.fn<typeof fetch>();
const body = (i = 0) => JSON.parse(String(fetchMock.mock.calls[i][1]?.body));
const reply = (content: string, finish_reason = 'stop') => Response.json({ choices: [{ finish_reason, message: { content } }] });

beforeEach(() => {
  setProvider('azure');
  vi.stubEnv('AZURE_FOUNDRY_ENDPOINT', 'https://bob.services.ai.azure.com');
  vi.stubEnv('AZURE_FOUNDRY_API_KEY', 'test-key');
  vi.stubEnv('AZURE_FOUNDRY_FAST_MODEL', 'quick');
  vi.stubEnv('AZURE_FOUNDRY_STRONG_MODEL', '');
  vi.stubGlobal('fetch', fetchMock.mockReset());
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  setProvider('claude');
});

it('uses the resource key and deployment for dictation, with one deployment by default', async () => {
  expect(models()).toEqual({ fast: 'quick', strong: 'quick' });
  fetchMock.mockResolvedValueOnce(reply('Hello there.'));
  expect(await tidy('hello there', 'Messages')).toBe('Hello there.');
  const [url, init] = fetchMock.mock.calls[0];
  expect(String(url)).toBe('https://bob.services.ai.azure.com/openai/v1/chat/completions');
  expect(init?.headers).toMatchObject({ 'api-key': 'test-key' });
  expect(init?.headers).not.toHaveProperty('Authorization');
  expect(body()).toMatchObject({ model: 'quick', max_completion_tokens: 2000 });
  expect(body()).not.toHaveProperty('reasoning_effort');
  expect(body()).not.toHaveProperty('max_tokens');
});

it('sends screenshots and tools to a separate deployment and reads actions', async () => {
  vi.stubEnv('AZURE_FOUNDRY_ENDPOINT', 'https://bob.openai.azure.com/openai/v1');
  vi.stubEnv('AZURE_FOUNDRY_STRONG_MODEL', 'vision');
  const content = asParts([{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'abc' } }]);
  const call = { type: 'function', id: 'c1', function: { name: 'left_click', arguments: '{"coordinate":[12,34]}' } };
  fetchMock.mockResolvedValueOnce(Response.json({ choices: [{ message: { content: null, tool_calls: [call] } }] }));
  const r = await complete({ system: 'sys', model: models().strong, messages: [{ role: 'user', content }], tools: PLAIN_TOOLS });
  expect(String(fetchMock.mock.calls[0][0])).toBe('https://bob.openai.azure.com/openai/v1/chat/completions');
  expect(body()).toMatchObject({ model: 'vision', tools: PLAIN_TOOLS });
  expect(body().messages[1].content[0].image_url.url).toBe('data:image/jpeg;base64,abc');
  expect(r.calls).toEqual([{ id: 'c1', name: 'left_click', input: { coordinate: [12, 34] } }]);
});

it('retries a rejected token field only on an explicit unsupported parameter error', async () => {
  fetchMock.mockResolvedValueOnce(Response.json({ error: { code: 'unsupported_parameter', param: 'max_completion_tokens' } }, { status: 400 }))
    .mockResolvedValueOnce(reply('OK'));
  await complete({ ...request, maxTokens: 100 });
  expect(body(1).max_tokens).toBe(100);
  expect(body(1)).not.toHaveProperty('max_completion_tokens');
});

it('requests JSON and asks the user if Azure filters the risk check', async () => {
  fetchMock.mockResolvedValueOnce(reply('{"consequential":false}', 'content_filter'));
  const result = await decide(vi.fn(), 'press Return', '', new AbortController().signal);
  expect(body().response_format).toEqual({ type: 'json_object' });
  expect(result).toEqual({ consequential: true, question: 'Go ahead and press Return?' });
});

it.each([
  ['AZURE_FOUNDRY_ENDPOINT', 'https://bob.openai.azure.com.example.org'],
  ['AZURE_FOUNDRY_ENDPOINT', 'http://bob.services.ai.azure.com'],
  ['AZURE_FOUNDRY_API_KEY', ''],
  ['AZURE_FOUNDRY_FAST_MODEL', ''],
])('checks %s before sending', async (key, value) => {
  vi.stubEnv(key, value);
  await expect(complete(request)).rejects.toThrow(key);
  expect(fetchMock).not.toHaveBeenCalled();
});

it.each([[400, /capabilities/], [401, /AZURE_FOUNDRY_API_KEY/], [403, /Access denied/], [404, /quick/], [429, /quota/]] as const)
  ('explains Azure HTTP %s', async (status, expected) => {
    fetchMock.mockResolvedValueOnce(new Response('error', { status }));
    await expect(complete(request)).rejects.toThrow(expected);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

it('keeps an in-flight local tool turn and its history off Azure after switching', async () => {
  setProvider('local');
  fetchMock.mockImplementationOnce(async () => {
    setProvider('azure');
    const tool_calls = [{ id: 'x', type: 'function', function: { name: 'unknown', arguments: '{}' } }];
    return Response.json({ choices: [{ message: { content: null, tool_calls } }] });
  }).mockResolvedValueOnce(reply('local answer')).mockResolvedValueOnce(reply('cloud answer'));
  const say = vi.fn();
  await chat('local question', '', say, vi.fn());
  await chat('cloud question', '', say, vi.fn());
  expect(fetchMock.mock.calls[1][1]?.headers).not.toHaveProperty('api-key');
  expect(fetchMock.mock.calls[2][1]?.headers).toHaveProperty('api-key');
  expect(body(2).messages).toHaveLength(2);
  expect(body(2).messages[1].content).toContain('cloud question');
  expect(say).toHaveBeenLastCalledWith('cloud answer');
});
