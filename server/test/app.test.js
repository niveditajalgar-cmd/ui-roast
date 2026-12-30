import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createApp } from '../src/app.js';
import { parseSettings } from '../src/env.js';
import { claudeReviewer } from '../src/reviewers/claude.js';
import { parseCritique } from '../src/parse.js';
import { geminiReviewer } from '../src/reviewers/gemini.js';
import { openRouterReviewer } from '../src/reviewers/openrouter.js';
import { toClientResult } from '../src/schema.js';

// A valid PNG header for the given size is all the server inspects.
function png(width, height) {
  const buf = Buffer.alloc(33);
  Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').copy(buf);
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

const issue = (over = {}) => ({
  title: 'Low contrast', severity: 'low', box: { x1: 100, y1: 50, x2: 300, y2: 150 },
  roast: 'r', why: 'w', fix: 'f', css: '', ...over,
});
const critique = (over = {}) => ({
  isInterface: true, score: 41.6, verdict: 'v', strength: 's', issues: [issue()], ...over,
});

const servers = [];
after(() => servers.forEach((s) => s.close()));

async function start(respond, options = {}) {
  const calls = [];
  const client = respond && {
    messages: { parse: async (params) => { calls.push(params); return respond(); } },
  };
  const reviewer = client && claudeReviewer({ client, model: 'test-model' });
  const server = createApp({ reviewer, ...options }).listen(0);
  servers.push(server);
  await new Promise((r) => server.once('listening', r));
  const base = `http://localhost:${server.address().port}`;
  const post = (bytes, doneness = 'medium') => {
    const form = new FormData();
    if (bytes) form.append('screenshot', new Blob([bytes]), 'shot.png');
    form.append('doneness', doneness);
    return fetch(`${base}/api/roast`, { method: 'POST', body: form });
  };
  return { base, post, calls };
}
const ok = (over) => () => ({ stop_reason: 'end_turn', parsed_output: critique(over) });

test('returns a critique with percentage boxes', async () => {
  const { post, calls } = await start(ok());
  const res = await post(png(1000, 500), 'rare');
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.score, 42);
  assert.deepEqual(body.issues[0].box, { x: 10, y: 10, w: 20, h: 20 });
  assert.equal(calls[0].messages[0].content[0].source.media_type, 'image/png');
  assert.match(calls[0].messages[0].content[1].text, /1000 pixels wide and 500.*Gentle/);
});

test('rejects missing files, non-images and oversized images before calling the API', async () => {
  const { post, calls } = await start(ok());
  assert.equal((await post(null)).status, 400);
  assert.equal((await post(Buffer.from('<svg onload=alert(1)>'))).status, 415);
  assert.equal((await post(png(5000, 100))).status, 413);
  assert.equal((await post(Buffer.alloc(7 * 1024 * 1024))).status, 413);
  assert.equal(calls.length, 0);
});

test('explains photos, refusals and incomplete answers', async () => {
  const photo = await start(ok({ isInterface: false, issues: [] }));
  assert.equal((await photo.post(png(10, 10))).status, 422);
  const refusal = await start(() => ({ stop_reason: 'refusal', parsed_output: null }));
  assert.equal((await refusal.post(png(10, 10))).status, 422);
  const cut = await start(() => ({ stop_reason: 'max_tokens', parsed_output: null }));
  assert.equal((await cut.post(png(10, 10))).status, 502);
});

test('does not leak upstream error details', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { post } = await start(() => { throw Object.assign(new Error('secret sk-123'), { status: 401 }); });
  const res = await post(png(10, 10));
  assert.equal(res.status, 502);
  assert.doesNotMatch(await res.text(), /sk-123/);
});

test('runs without a key and limits roasts per visitor', async () => {
  const keyless = await start(null);
  assert.deepEqual(await (await fetch(`${keyless.base}/api/health`)).json(), { live: false, reviewer: null });
  assert.equal((await keyless.post(png(10, 10))).status, 503);

  const limited = await start(ok(), { roastsPerHour: 1 });
  assert.equal((await limited.post(png(1000, 500))).status, 200);
  assert.equal((await limited.post(png(1000, 500))).status, 429);
});

test('clamps boxes, drops empty ones and sorts by severity', () => {
  const result = toClientResult(
    critique({
      score: 140,
      issues: [
        issue({ title: 'b', box: { x1: 300, y1: 90, x2: -50, y2: 500 } }),
        issue({ title: 'gone', box: { x1: 2000, y1: 0, x2: 2100, y2: 10 } }),
        issue({ title: 'a', severity: 'high' }),
      ],
    }),
    { width: 1000, height: 100 },
  );
  assert.equal(result.score, 100);
  assert.deepEqual(result.issues.map((i) => i.title), ['a', 'b']);
  assert.deepEqual(result.issues[1].box, { x: 0, y: 90, w: 30, h: 10 });
});

test('OpenRouter: sends the image and accepts fenced JSON with 0 to 1000 boxes', async () => {
  let sent;
  const reviewer = openRouterReviewer({
    apiKey: 'k',
    fetch: async (_url, options) => {
      sent = JSON.parse(options.body);
      const content = 'Sure!\n```json\n' + JSON.stringify(critique()) + '\n```';
      return Response.json({ choices: [{ message: { content } }] });
    },
  });
  const { post } = await start(null, { reviewer });
  const res = await post(png(640, 480));
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).issues[0].box, { x: 10, y: 5, w: 20, h: 10 });
  assert.match(sent.messages[1].content[1].image_url.url, /^data:image\/png;base64,/);
  assert.match(sent.model, /:free$/);
});

test('OpenRouter: explains failures, including ones inside a 200 response', async (t) => {
  t.mock.method(console, 'error', () => {});
  const cases = [
    [() => Response.json({ error: { code: 401, message: 'x' } }, { status: 401 }), 502, /OPENROUTER_API_KEY/],
    [() => Response.json({ error: { code: 404, message: 'x' } }, { status: 404 }), 502, /settings\/privacy/],
    [() => Response.json({ error: { code: 429, message: 'x' } }), 503, /out of requests/],
    [() => Response.json({ choices: [{ message: { content: '{"score": 4' } }] }), 502, /incomplete/],
    [() => { throw new TypeError('fetch failed'); }, 504, /could not be reached/],
  ];
  for (const [respond, status, message] of cases) {
    const reviewer = openRouterReviewer({ apiKey: 'k', fetch: async () => respond() });
    const { post } = await start(null, { reviewer });
    const res = await post(png(10, 10));
    assert.equal(res.status, status);
    assert.match((await res.json()).error, message);
  }
});

test('an empty setting with a trailing space stays empty', () => {
  for (const eol of ['\n', '\r\n']) {
    assert.deepEqual({ ...parseSettings(['A= ', 'B=x ', 'C='].join(eol)) }, { A: '', B: 'x', C: '' });
  }
});

test('OpenRouter: moves on to the next model when one is overloaded, slow or unusable', async (t) => {
  t.mock.method(console, 'error', () => {});
  const good = () => Response.json({ choices: [{ message: { content: JSON.stringify(critique()) } }] });
  const bad = {
    overloaded: () => Response.json({ error: { code: 503, message: 'Provider returned error' } }),
    unusable: () => Response.json({ choices: [{ message: { content: 'I like it' } }] }),
    slow: (signal) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))),
  };
  for (const [name, respond] of Object.entries(bad)) {
    const tried = [];
    const reviewer = openRouterReviewer({
      apiKey: 'k',
      models: ['one', 'two'],
      attemptMs: 50,
      fetch: async (_url, { body, signal }) => {
        tried.push(JSON.parse(body).model);
        return tried.length === 1 ? respond(signal) : good();
      },
    });
    const { post } = await start(null, { reviewer });
    assert.equal((await post(png(10, 10))).status, 200, name);
    assert.deepEqual(tried, ['one', 'two'], name);
  }
});

test('OpenRouter: does not repeat a request that a bad key will always fail', async (t) => {
  t.mock.method(console, 'error', () => {});
  let count = 0;
  const reviewer = openRouterReviewer({
    apiKey: 'k',
    fetch: async () => { count++; return Response.json({ error: { code: 401, message: 'x' } }, { status: 401 }); },
  });
  const { post } = await start(null, { reviewer });
  assert.equal((await post(png(10, 10))).status, 502);
  assert.equal(count, 1);
});

test('OpenRouter: repairs small format mistakes without inventing anything', () => {
  const messy = {
    score: '62/100',
    verdict: ' Fine ',
    issues: [
      { title: 'Array box', severity: 'Critical', box: ['10', 20, 30, 40], fix: 'f' },
      { title: 'No box', severity: 'low', fix: 'f' },
    ],
  };
  const result = parseCritique('<think>{maybe}</think>\n' + JSON.stringify(messy));
  assert.equal(result.score, 62);
  assert.equal(result.verdict, 'Fine');
  assert.equal(result.issues.length, 1);
  assert.equal(result.issues[0].severity, 'high');
  assert.deepEqual(result.issues[0].box, { x1: 10, y1: 20, x2: 30, y2: 40 });

  assert.equal(parseCritique(JSON.stringify({ ...messy, score: undefined })), null);
  assert.equal(parseCritique(JSON.stringify({ ...messy, issues: [messy.issues[1]] })), null);
  assert.equal(parseCritique('{"score": 4'), null);
  assert.equal(parseCritique(undefined), null);
});

test('OpenRouter: understands boxes in fractions and in pixels', async () => {
  for (const box of [
    { x1: 0.1, y1: 0.2, x2: 0.5, y2: 0.4 },
    { x1: 200, y1: 200, x2: 1000.5, y2: 400 },
  ]) {
    const content = JSON.stringify(critique({ issues: [issue({ box })] }));
    const reviewer = openRouterReviewer({
      apiKey: 'k',
      fetch: async () => Response.json({ choices: [{ message: { content } }] }),
    });
    const { post } = await start(null, { reviewer });
    const [{ box: shown }] = (await (await post(png(2000, 1000))).json()).issues;
    assert.equal(shown.x, 10);
    assert.equal(shown.y, 20);
    assert.equal(shown.h, 20);
  }
});

const geminiIssue = ({ box, ...rest } = issue()) => ({ ...rest, box_2d: [50, 100, 150, 300] });
const geminiReply = (over = {}) =>
  Response.json({
    candidates: [
      {
        finishReason: 'STOP',
        content: { parts: [{ text: JSON.stringify(critique({ issues: [geminiIssue()], ...over })) }] },
      },
    ],
  });

test('Gemini: sends the image and reads boxes in its top, left, bottom, right order', async () => {
  let url;
  let options;
  const reviewer = geminiReviewer({
    apiKey: 'k',
    fetch: async (...args) => { [url, options] = args; return geminiReply(); },
  });
  const { base, post } = await start(null, { reviewer });
  assert.deepEqual(await (await fetch(`${base}/api/health`)).json(), { live: true, reviewer: 'Gemini' });
  const res = await post(png(640, 480));
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).issues[0].box, { x: 10, y: 5, w: 20, h: 10 });
  assert.match(url, /gemini-3\.5-flash-lite:generateContent$/);
  assert.equal(options.headers['x-goog-api-key'], 'k');
  assert.equal(JSON.parse(options.body).contents[0].parts[0].inlineData.mimeType, 'image/png');
});

test('Gemini: retries without the schema, then moves on to the next model', async (t) => {
  t.mock.method(console, 'error', () => {});
  const fail = (code, message = 'x') => Response.json({ error: { code, message } }, { status: code });
  const run = async (replies) => {
    const urls = [];
    const reviewer = geminiReviewer({
      apiKey: 'k',
      models: ['one', 'two'],
      fetch: async (url) => { urls.push(url.match(/models\/(\w+)/)[1]); return replies.shift()(); },
    });
    const { post } = await start(null, { reviewer });
    const res = await post(png(10, 10));
    return { status: res.status, body: await res.json(), urls };
  };
  const schema = await run([() => fail(400, 'Unknown field'), geminiReply]);
  assert.deepEqual([schema.status, schema.urls], [200, ['one', 'one']]);

  const busy = await run([() => fail(503), geminiReply]);
  assert.deepEqual([busy.status, busy.urls], [200, ['one', 'two']]);

  const badKey = await run([() => fail(400, 'API key not valid.')]);
  assert.deepEqual([badKey.status, badKey.urls], [502, ['one']]);
  assert.match(badKey.body.error, /GEMINI_API_KEY/);

  const limit = await run([() => fail(429), () => fail(429)]);
  assert.match(limit.body.error, /limit was reached/);

  const blocked = await run([() => Response.json({ promptFeedback: { blockReason: 'SAFETY' } })]);
  assert.equal(blocked.status, 422);
});
