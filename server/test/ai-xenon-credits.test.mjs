// Xenon AI on Xenon credits (ai-xenon-credits.js): the Claude loop of
// ai-anthropic.js with the supporter hub as its transport.
//
// The rules these tests hold:
//  - the remembered XS pass is traded once for a session token; the pass goes
//    only to /ai/session, the token only to the credits routes;
//  - a token the hub stopped accepting is replaced once, not retried forever;
//  - the model is a tier name, never an id, and helpers always run on Haiku;
//  - the time rides on the latest user turn, so the system text is cacheable;
//  - the tools still run here, through the caller's executeTool;
//  - Bit's automatic lines never spend credits.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { readFileSync } from './browser-source.mjs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { appStringsSource, appStrings, textsOf } from './i18n-source.mjs';
import { engineSource } from './engine-source.mjs';

const require = createRequire(import.meta.url);
// Each round writes a cost line to server.log: never the real one.
process.env.XENON_LOG_DIR = mkdtempSync(join(tmpdir(), 'xenon-log-'));
const redeem = require('../store-supporters/supporter-redeem.js');
const X = require('../store-supporters/ai-xenon-credits.js');
const sparksWallet = require('../store-supporters/sparks-wallet.js');
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

const CODE = 'XSABCDEFGHJKLM';
const OTHER = CODE.slice(0, -1) + (CODE.endsWith('A') ? 'B' : 'A');
const withPass = () => {
  const dir = mkdtempSync(join(tmpdir(), 'xenon-credits-'));
  writeFileSync(join(dir, 'supporter-code.json'), JSON.stringify({ code: CODE }));
  return dir;
};
const reply = (content, stop = 'end_turn', balance = 250) => ({
  id: 'msg', type: 'message', role: 'assistant', content, stop_reason: stop,
  usage: { input_tokens: 10, output_tokens: 20 }, xenon: { credits: 1.2, balance },
});

// Records each hub call and answers from `routes[pathname]` (a value or a function).
function hub(routes) {
  const calls = [];
  redeem._setTransport(async (url, body, maxBytes, timeoutMs) => {
    const path = new URL(url).pathname;
    calls.push({ path, body: JSON.parse(JSON.stringify(body)), maxBytes, timeoutMs });
    const r = routes[path];
    return typeof r === 'function' ? r(body, calls) : r;
  });
  return calls;
}

const session = { ok: true, token: 'tok-1', exp: Math.floor(Date.now() / 1000) + 3600 };
const history = [{ role: 'user', parts: [{ text: 'make me a clock' }] }];
const noTool = async () => ({ fnResult: {}, clientActions: [] });

beforeEach(() => { X._reset(); redeem._setTransport(null); });

test('no saved pass: nothing is sent and the turn says why', async () => {
  const calls = hub({});
  const dir = mkdtempSync(join(tmpdir(), 'xenon-credits-'));
  await assert.rejects(X.chat({ dataDir: dir, model: 'sonnet', history, systemText: 's', executeTool: noTool }), { code: 'no_code' });
  assert.equal(calls.length, 0);
});

test('the pass goes only to /ai/session; each round carries the token, the tier and the turn note', async () => {
  const dir = withPass();
  const calls = hub({ '/ai/session': session, '/ai/messages': reply([{ type: 'text', text: 'Done' }]) });
  const out = await X.chat({ dataDir: dir, model: 'opus', history, systemText: 'SYSTEM', turnNote: 'Current date and time: now. ', executeTool: noTool });
  assert.equal(out.text, 'Done');
  assert.equal(out.balance, 250);
  assert.deepEqual(calls.map((c) => c.path), ['/ai/session', '/ai/messages']);
  assert.deepEqual(calls[0].body, { code: CODE });
  const msg = calls[1].body;
  assert.equal(msg.token, 'tok-1');
  assert.equal(msg.model, 'haiku', 'a plain answer runs on Haiku whatever the creation model');
  assert.equal(msg.system, 'SYSTEM');
  assert.equal(msg.max_tokens, X.CHAT_MAX_TOKENS, 'a chat round is short: one that runs long is handed over');
  assert.equal(msg.helper, undefined, 'a chat round is Bit: the hub adds the brain');
  assert.ok(!JSON.stringify(msg).includes(CODE), 'the pass never rides on a credits call');
  assert.deepEqual(msg.messages[0].content[0], { type: 'text', text: 'Current date and time: now.' });
  assert.ok(calls[1].timeoutMs >= 120000, 'a creation gets time to be written');

  // The session is reused for the next turn.
  await X.chat({ dataDir: dir, model: 'opus', history, systemText: 'SYSTEM', executeTool: noTool });
  assert.equal(calls.filter((c) => c.path === '/ai/session').length, 1);
});

test('tools run here and their results go back on the next round', async () => {
  const dir = withPass();
  let round = 0;
  const calls = hub({
    '/ai/session': session,
    '/ai/messages': () => (++round === 1
      ? reply([{ type: 'tool_use', id: 'tu1', name: 'get_stats', input: { what: 'cpu' } }], 'tool_use')
      : reply([{ type: 'text', text: 'CPU is fine' }])),
  });
  const ran = [];
  const out = await X.chat({
    dataDir: dir, model: 'sonnet', history, systemText: 's',
    geminiTools: [{ name: 'get_stats', description: 'd', parameters: { type: 'OBJECT', properties: { what: { type: 'STRING' } } } }],
    executeTool: async (name, args) => { ran.push([name, args]); return { fnResult: { cpu: 12 }, clientActions: [{ action: 'x' }] }; },
  });
  assert.deepEqual(ran, [['get_stats', { what: 'cpu' }]]);
  assert.equal(out.text, 'CPU is fine');
  assert.deepEqual(out.clientActions, [{ action: 'x' }]);
  const second = calls.filter((c) => c.path === '/ai/messages')[1].body;
  assert.equal(second.tools[0].name, 'get_stats');
  const last = second.messages[second.messages.length - 1];
  assert.equal(last.content[0].type, 'tool_result');
  assert.equal(last.content[0].tool_use_id, 'tu1');
});

test('a token the hub refuses is replaced once; a second refusal stops', async () => {
  const dir = withPass();
  let n = 0;
  const calls = hub({
    '/ai/session': () => ({ ...session, token: 'tok-' + (++n) }),
    '/ai/messages': (body) => (body.token === 'tok-2' ? reply([{ type: 'text', text: 'ok' }]) : { ok: false, error: 'bad_token' }),
  });
  assert.equal((await X.chat({ dataDir: dir, history, systemText: 's', executeTool: noTool })).text, 'ok');
  assert.equal(calls.filter((c) => c.path === '/ai/session').length, 2);

  X._reset();
  const stuck = hub({ '/ai/session': session, '/ai/messages': { ok: false, error: 'bad_token' } });
  await assert.rejects(X.chat({ dataDir: dir, history, systemText: 's', executeTool: noTool }), { code: 'bad_code' });
  assert.equal(stuck.filter((c) => c.path === '/ai/messages').length, 2);
});

test('hub refusals become clear codes, with the balance when there is one', async () => {
  const dir = withPass();
  hub({ '/ai/session': session, '/ai/messages': { ok: false, error: 'no_credits', balance: 0.4 } });
  await assert.rejects(X.chat({ dataDir: dir, history, systemText: 's', executeTool: noTool }), (e) => e.code === 'no_credits' && e.balance === 0.4);
  hub({ '/ai/session': session, '/ai/messages': { ok: false, error: 'something new' } });
  await assert.rejects(X.chat({ dataDir: dir, history, systemText: 's', executeTool: noTool }), { code: 'network' });
  X._reset();
  hub({ '/ai/session': { ok: false, error: 'bad_code' } });
  await assert.rejects(X.chat({ dataDir: dir, history, systemText: 's', executeTool: noTool }), { code: 'bad_code' });
});

test('a dead pass does not hide the Sparks code beside it, and is not asked again each round', async () => {
  const dir = withPass();
  const calls = hub({
    '/wallet/merge': { ok: false, error: 'bad_code', which: 'pass' },
    '/ai/session': (body) => (body.code.startsWith('XC') ? session : { ok: false, error: 'bad_code' }),
    '/ai/messages': reply([{ type: 'text', text: 'ok' }]),
  });
  await sparksWallet.saveTypedWalletCode(dir, 'XC-ABCD-EFGH-JKLM');
  assert.equal((await X.chat({ dataDir: dir, history, systemText: 's', executeTool: noTool })).text, 'ok');
  assert.equal((await X.chat({ dataDir: dir, history, systemText: 's', executeTool: noTool })).text, 'ok');
  assert.equal(calls.filter((c) => c.path === '/ai/session').length, 2, 'the pass once, the code once');
});

test('a creation is handed to the chosen model; what Haiku asked for never runs', async () => {
  const dir = withPass();
  const calls = hub({
    '/ai/session': session,
    '/ai/messages': (body) => {
      if (body.model === 'haiku') return reply([{ type: 'tool_use', id: 'h1', name: 'create_preset', input: { kind: 'theme' } }], 'tool_use');
      const done = body.messages.some((m) => Array.isArray(m.content) && m.content.some((b) => b.type === 'tool_result'));
      return done ? reply([{ type: 'text', text: 'Here it is' }]) : reply([{ type: 'tool_use', id: 'o1', name: 'create_preset', input: { kind: 'widget' } }], 'tool_use');
    },
  });
  const ran = [];
  const out = await X.chat({
    dataDir: dir, model: 'opus', history, systemText: 's',
    geminiTools: ['create_preset', 'marketplace_search', 'my_widgets', 'media_playpause', 'set_timer'].map((name) => ({ name, description: 'd', parameters: { type: 'OBJECT', properties: {} } })),
    executeTool: async (name, args) => { ran.push(args.kind); return { fnResult: { ok: true }, clientActions: [] }; },
  });
  assert.equal(out.text, 'Here it is');
  assert.deepEqual(ran, ['widget'], 'only the call of the chosen model ran');
  const rounds = calls.filter((c) => c.path === '/ai/messages').map((c) => c.body);
  assert.deepEqual(rounds.map((b) => b.model), ['haiku', 'opus', 'opus']);
  assert.deepEqual(rounds.map((b) => b.use), ['chat', 'create', 'create'], 'the hub books the chat apart from the making');
  assert.equal(rounds[0].tools.length, 5, 'Haiku sees every tool');
  for (const b of rounds.slice(1)) assert.deepEqual(b.tools.map((t) => t.name), ['create_preset', 'marketplace_search', 'my_widgets'], 'the creation model gets the creation kit, and can read a widget it changes');
});

test('a Haiku round cut at its length limit is handed to the chosen model, with or without a tool call', async () => {
  for (const cut of [[{ type: 'text', text: 'Here is the fixed index.html: <div' }], [{ type: 'tool_use', id: 'h1', name: 'create_widget', input: {} }]]) {
    const dir = withPass();
    const calls = hub({
      '/ai/session': session,
      '/ai/messages': (b) => (b.model === 'haiku' ? reply(cut, 'max_tokens') : reply([{ type: 'text', text: 'Fixed' }])),
    });
    const out = await X.chat({ dataDir: dir, model: 'sonnet', history, systemText: 's', executeTool: noTool });
    assert.equal(out.text, 'Fixed');
    const rounds = calls.filter((c) => c.path === '/ai/messages').map((c) => c.body);
    assert.deepEqual(rounds.map((b) => b.model), ['haiku', 'sonnet']);
    assert.equal(rounds[0].max_tokens, X.CHAT_MAX_TOKENS);
    assert.equal(rounds[1].max_tokens, 32000, 'the creation round gets the creation length');
    X._reset();
  }
});

test('the reasoning level the user picked rides on the creation rounds only, with room to match', async () => {
  for (const [effort, sent, room] of [['low', 'low', 32000], ['medium', 'medium', 32000], ['high', 'high', 64000], [undefined, 'medium', 32000], ['max', 'medium', 32000]]) {
    const dir = withPass();
    const calls = hub({
      '/ai/session': session,
      '/ai/messages': (b) => {
        if (b.model === 'haiku') return reply([{ type: 'tool_use', id: 'h1', name: 'create_widget', input: {} }], 'tool_use');
        const done = b.messages.some((m) => Array.isArray(m.content) && m.content.some((k) => k.type === 'tool_result'));
        return done ? reply([{ type: 'text', text: 'Done' }]) : reply([{ type: 'tool_use', id: 's1', name: 'create_widget', input: {} }], 'tool_use');
      },
    });
    await X.chat({ dataDir: dir, model: 'sonnet', effort, history, systemText: 's', executeTool: noTool });
    const rounds = calls.filter((c) => c.path === '/ai/messages').map((c) => c.body);
    assert.deepEqual(rounds.map((b) => b.model), ['haiku', 'sonnet', 'sonnet']);
    assert.equal(rounds[0].effort, undefined, "the chat round keeps Haiku's own level");
    for (const b of rounds.slice(1)) {
      assert.equal(b.effort, sent, String(effort));
      assert.equal(b.max_tokens, room, String(effort));
    }
    X._reset();
  }
  assert.deepEqual(X.EFFORTS, ['low', 'medium', 'high']);
});

test('a tool the turn already called stays in the creation kit', async () => {
  const dir = withPass();
  let round = 0;
  const calls = hub({
    '/ai/session': session,
    '/ai/messages': (body) => {
      round++;
      if (round === 1) return reply([{ type: 'tool_use', id: 's1', name: 'get_stats', input: {} }], 'tool_use');
      if (round === 2) return reply([{ type: 'tool_use', id: 'h1', name: 'create_widget', input: {} }], 'tool_use');
      return reply([{ type: 'text', text: 'Done' }]);
    },
  });
  await X.chat({
    dataDir: dir, model: 'sonnet', history, systemText: 's', executeTool: noTool,
    geminiTools: ['get_stats', 'create_widget', 'media_next'].map((name) => ({ name, description: 'd', parameters: { type: 'OBJECT', properties: {} } })),
  });
  const rounds = calls.filter((c) => c.path === '/ai/messages').map((c) => c.body);
  assert.deepEqual(rounds.map((b) => b.model), ['haiku', 'haiku', 'sonnet']);
  assert.deepEqual(rounds[2].tools.map((t) => t.name), ['get_stats', 'create_widget']);
});

test('ordinary tools stay on Haiku, and Haiku chosen for creations is never asked twice', async () => {
  const dir = withPass();
  let round = 0;
  const calls = hub({
    '/ai/session': session,
    '/ai/messages': () => (++round === 1
      ? reply([{ type: 'tool_use', id: 't1', name: 'media_playpause', input: {} }], 'tool_use')
      : reply([{ type: 'text', text: 'Paused' }])),
  });
  await X.chat({ dataDir: dir, model: 'sonnet', history, systemText: 's', executeTool: noTool });
  assert.deepEqual(calls.filter((c) => c.path === '/ai/messages').map((c) => c.body.model), ['haiku', 'haiku']);

  round = 0;
  const again = hub({ '/ai/session': session, '/ai/messages': () => (++round === 1
    ? reply([{ type: 'tool_use', id: 'h1', name: 'create_widget', input: {} }], 'tool_use')
    : reply([{ type: 'text', text: 'Done' }])) });
  await X.chat({ dataDir: dir, model: 'haiku', history, systemText: 's', executeTool: noTool });
  assert.deepEqual(again.filter((c) => c.path === '/ai/messages').map((c) => c.body.model), ['haiku', 'haiku']);
  assert.deepEqual(again.filter((c) => c.path === '/ai/messages').map((c) => c.body.max_tokens), [32000, 32000], 'Haiku making the creation gets the creation length');
  assert.deepEqual(again.filter((c) => c.path === '/ai/messages').map((c) => c.body.effort), ['medium', 'medium'], "and the user's level on every round");
});

test('looking up the Deck catalog to run one action stays on Haiku; the creation model still gets the catalog', async () => {
  const dir = withPass();
  let round = 0;
  const calls = hub({
    '/ai/session': session,
    '/ai/messages': (body) => {
      if (body.model !== 'haiku') return reply([{ type: 'text', text: 'Made' }]);
      round++;
      if (round === 1) return reply([{ type: 'tool_use', id: 'c1', name: 'deck_action_catalog', input: {} }], 'tool_use');
      if (round === 2) return reply([{ type: 'tool_use', id: 'r1', name: 'run_deck_action', input: { action: { type: 'hotkey', keys: 'ctrl+c' } } }], 'tool_use');
      if (round === 3) return reply([{ type: 'text', text: 'Pressed' }]);
      return reply([{ type: 'tool_use', id: 'k1', name: 'configure_deck', input: {} }], 'tool_use');
    },
  });
  const tools = ['deck_action_catalog', 'run_deck_action', 'configure_deck', 'media_playpause'].map((name) => ({ name, description: 'd', parameters: { type: 'OBJECT', properties: {} } }));
  const ran = [];
  const out = await X.chat({ dataDir: dir, model: 'opus', history, systemText: 's', geminiTools: tools,
    executeTool: async (name) => { ran.push(name); return { fnResult: { ok: true }, clientActions: [] }; } });
  assert.equal(out.text, 'Pressed');
  assert.deepEqual(ran, ['deck_action_catalog', 'run_deck_action']);
  assert.deepEqual(calls.filter((c) => c.path === '/ai/messages').map((c) => c.body.model), ['haiku', 'haiku', 'haiku']);
  round = 3;
  const made = hub({ '/ai/session': session, '/ai/messages': (body) => (body.model === 'haiku' ? reply([{ type: 'tool_use', id: 'k1', name: 'configure_deck', input: {} }], 'tool_use') : reply([{ type: 'text', text: 'Made' }])) });
  await X.chat({ dataDir: dir, model: 'opus', history, systemText: 's', geminiTools: tools, executeTool: async () => ({ fnResult: { ok: true }, clientActions: [] }) });
  const opus = made.filter((c) => c.path === '/ai/messages' && c.body.model === 'opus');
  assert.ok(opus.length && opus[0].body.tools.some((t) => t.name === 'deck_action_catalog'), 'configure_deck hands over, with the catalog');
});

test('every creation tool the router knows is a real Xenon AI tool', () => {
  const server = engineSource();
  for (const name of X.CREATION_TOOLS) assert.ok(server.includes(`{ name: '${name}',`), name);
  assert.equal(X.CHAT_MODEL, 'haiku');
});

test('a busy round is asked again after a short wait, and gives up after the last one', async () => {
  const waits = [];
  X._setSleep(async (ms) => { waits.push(ms); });
  try {
    let n = 0;
    const calls = hub({ '/ai/session': session, '/ai/messages': () => (++n < 3 ? { ok: false, error: 'busy' } : reply([{ type: 'text', text: 'ok' }])) });
    const out = await X.chat({ dataDir: withPass(), model: 'sonnet', history, systemText: 's', executeTool: noTool });
    assert.match(JSON.stringify(out), /ok/);
    assert.deepEqual(waits, [...X.BUSY_WAITS_MS]);
    assert.equal(calls.filter((c) => c.path === '/ai/messages').length, 3);

    X._reset(); waits.length = 0;
    const again = hub({ '/ai/session': session, '/ai/messages': { ok: false, error: 'busy' } });
    await assert.rejects(X.chat({ dataDir: withPass(), model: 'sonnet', history, systemText: 's', executeTool: noTool }), { code: 'busy' });
    assert.equal(again.filter((c) => c.path === '/ai/messages').length, X.BUSY_WAITS_MS.length + 1);

    X._reset(); waits.length = 0;
    hub({ '/ai/session': session, '/ai/messages': { ok: false, error: 'no_credits', balance: 0 } });
    await assert.rejects(X.chat({ dataDir: withPass(), model: 'sonnet', history, systemText: 's', executeTool: noTool }), { code: 'no_credits' });
    assert.deepEqual(waits, [], 'only busy is asked again');
  } finally { X._setSleep(null); }
});

test('a busy round that came slowly is not asked again, and a wait Anthropic asks for is kept', async () => {
  const waits = [];
  let clock = 0;
  X._setSleep(async (ms) => { waits.push(ms); });
  X._setNow(() => clock);
  try {
    const slow = hub({ '/ai/session': session, '/ai/messages': () => { clock += 95000; return { ok: false, error: 'busy' }; } });
    await assert.rejects(X.chat({ dataDir: withPass(), model: 'opus', history, systemText: 's', executeTool: noTool }), { code: 'busy' });
    assert.equal(slow.filter((c) => c.path === '/ai/messages').length, 1, 'a long cut answer is paid once, not three times');
    assert.deepEqual(waits, []);

    X._reset(); clock = 0;
    let n = 0;
    hub({ '/ai/session': session, '/ai/messages': () => (++n === 1 ? { ok: false, error: 'busy', retryAfter: 12 } : n === 2 ? { ok: false, error: 'busy', retryAfter: 600 } : reply([{ type: 'text', text: 'ok' }])) });
    await X.chat({ dataDir: withPass(), model: 'sonnet', history, systemText: 's', executeTool: noTool });
    assert.deepEqual(waits, [12000, 30000], 'the longer wait wins, never past 30 s');
  } finally { X._setSleep(null); X._setNow(null); }
});

test('every paid round leaves its cost in server.log, tokens and credits, no text', async () => {
  hub({ '/ai/session': session, '/ai/messages': { ...reply([{ type: 'text', text: 'private words' }]), usage: { input_tokens: 900, output_tokens: 4200, cache_read_input_tokens: 15000, cache_creation_input_tokens: 300 } } });
  await X.chat({ dataDir: withPass(), model: 'sonnet', history, systemText: 's', executeTool: noTool });
  const log = readFileSync(join(process.env.XENON_LOG_DIR, 'server.log'), 'utf8');
  assert.match(log, /\[ai\] Xenon AI round: haiku, end_turn, in 900 \+ cache read 15000 \+ cache write 300, out 4200, 1\.2 credits, \d+ s/);
  assert.doesNotMatch(log, /private words/);
});

test('a refused request keeps the hub\'s reason for the server log, never for the user', async () => {
  const dir = withPass();
  const why = 'This API key is not scoped to a workspace';
  hub({ '/ai/session': session, '/ai/messages': { ok: false, error: 'bad_request', detail: why } });
  await assert.rejects(X.chat({ dataDir: dir, history, systemText: 's', executeTool: noTool }), (e) => e.code === 'bad_request' && e.detail === why);
  const server = engineSource();
  assert.match(server, /if \(e && e\.detail\) console\.warn\('\[ai\] Xenon AI ' \+ code \+ ':', e\.detail\);/);
  assert.match(server, /JSON\.stringify\(\{ error: 'xenon_' \+ code, credits:/, 'the answer to the page carries the code only');
});

test('helpers always run on Haiku, with room for thinking', async () => {
  const dir = withPass();
  const calls = hub({ '/ai/session': session, '/ai/messages': reply([{ type: 'text', text: ' A summary ' }]) });
  let used = null;
  const text = await X.oneShot({ dataDir: dir, systemText: 'sum', userText: 'turns', maxTokens: 100, onUsage: (n, parts) => { used = [n, parts]; } });
  assert.equal(text, 'A summary');
  const body = calls[1].body;
  assert.equal(body.model, 'haiku');
  assert.ok(body.max_tokens >= 1024);
  assert.equal(body.effort, 'low', 'a helper does not need deep thought');
  assert.equal(body.helper, true, 'the hub leaves Bit\'s creative brain out of a small task');
  assert.deepEqual(used, [30, { input: 10, output: 20, credits: 1.2 }], 'the hub charge rides along');
  assert.equal(body.use, undefined, 'a helper that names nothing sends nothing');
});

// The hub's list (ai-proxy.js USES), so its Usage page says what Sparks were spent on.
const USES = ['chat', 'create', 'fix', 'lyrics', 'widget', 'summary', 'insight', 'roast', 'perf', 'disk'];

test('a helper says what it is for, and every helper in the server names its purpose', async () => {
  const dir = withPass();
  const calls = hub({ '/ai/session': session, '/ai/messages': reply([{ type: 'text', text: '{}' }]) });
  await X.oneShot({ dataDir: dir, systemText: 'translate', userText: '[]', maxTokens: 300, use: 'lyrics' });
  assert.equal(calls[1].body.use, 'lyrics');
  const S = engineSource();
  // Each call's arguments, up to its closing `})`: the lyrics and widget calls
  // name theirs at the call, completeWithUserAi passes its own `use` through.
  const sites = [...S.matchAll(/aiXenon\.oneShot\(\{|completeWithUserAi\(\{/g)].map((m) => S.slice(m.index, S.indexOf('})', m.index)));
  assert.ok(sites.length >= 8, String(sites.length));
  for (const args of sites) {
    assert.match(args, /\buse\b/, 'a helper call without its purpose: ' + args.slice(0, 90));
    const named = args.match(/\buse: '([a-z]+)'/);
    if (named) assert.ok(USES.includes(named[1]), named[1]);
  }
});

test('a helper sized for its answer gets the thinking on top (a lyrics translation came back cut)', async () => {
  const dir = withPass();
  const calls = hub({ '/ai/session': session, '/ai/messages': reply([{ type: 'text', text: '{}' }]) });
  // What Lyrics asks for a 19-line song: 256 + 19 x 50. Haiku spent all of it
  // thinking and writing, and the JSON stopped halfway.
  await X.oneShot({ dataDir: dir, systemText: 'translate', userText: '[]', maxTokens: 1206 });
  assert.ok(calls[1].body.max_tokens >= 1206 + 2048, String(calls[1].body.max_tokens));
});

test('a one-shot can carry a picture, placed before the words (the Game Companion screenshot)', async () => {
  const dir = withPass();
  const calls = hub({ '/ai/session': session, '/ai/messages': reply([{ type: 'text', text: 'Boss at half health.' }]) });
  const text = await X.oneShot({ dataDir: dir, systemText: 'sys', userText: 'tip?', maxTokens: 512, image: { mimeType: 'image/jpeg', data: 'QUJD' } });
  assert.equal(text, 'Boss at half health.');
  assert.deepEqual(calls[1].body.messages, [{ role: 'user', content: [
    { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'QUJD' } },
    { type: 'text', text: 'tip?' },
  ] }]);
});

test('the balance is numbers only, and a tier name is the only model accepted', async () => {
  const dir = withPass();
  hub({ '/ai/session': session, '/ai/balance': { ok: true, balance: 120.5, included: 100, topup: 20.5, monthly: 300, token: 'leak' } });
  assert.deepEqual(await X.balance(dir), { ok: true, balance: 120.5, included: 100, topup: 20.5, monthly: 300, open: false, wallet: false });
  // A Sparks code session (no pass) says so, and only as a boolean.
  hub({ '/ai/session': session, '/ai/balance': { ok: true, balance: 5, included: 0, topup: 5, monthly: 0, wallet: 'yes' } });
  assert.equal((await X.balance(dir)).wallet, false);
  hub({ '/ai/session': session, '/ai/balance': { ok: true, balance: 5, included: 0, topup: 5, monthly: 0, wallet: true } });
  assert.equal((await X.balance(dir)).wallet, true);
  // The email top-ups are matched by comes masked; a whole address never passes.
  for (const [sent, kept] of [['m•••@gmail.com', 'm•••@gmail.com'], ['mario@example.com', undefined], ['m•••', undefined], [42, undefined]]) {
    hub({ '/ai/session': session, '/ai/balance': { ok: true, balance: 1, included: 1, topup: 0, monthly: 300, email: sent } });
    assert.equal((await X.balance(dir)).email, kept, String(sent));
  }
  const empty = mkdtempSync(join(tmpdir(), 'xenon-credits-'));
  X._reset();
  assert.deepEqual(await X.balance(empty), { ok: false, error: 'no_code' });
  assert.equal(X.sanitizeModel('opus'), 'opus');
  assert.equal(X.sanitizeModel('claude-opus-5-5'), 'sonnet');
  assert.equal(X.sanitizeModel(undefined), 'sonnet');
});

test('the server routes the provider, keeps the time out of the system text, and spares Bit', () => {
  const S = engineSource();
  const at = S.indexOf("      if (provider === 'xenon') {\n        // Xenon credits");
  assert.ok(at > 0 && at < S.indexOf("      if (provider === 'openai' || provider === 'anthropic') {\n        // Server-mediated cloud providers"));
  const body = S.slice(at, S.indexOf('        return;\n      }', at));
  assert.match(body, /SYS_BASE\.slice\(SYS_NOW\.length\)/);
  assert.match(body, /turnNote: SYS_NOW/);
  // Tools by group (ai-tool-groups.js): the kit's list goes out, use_tools is answered by the kit.
  assert.match(body, /geminiTools: AI_TOOLS,/);
  assert.match(body, /executeTool: \(fnName, fnArgs\) => guarded\(fnName, fnArgs, \(\) => toolKit\.call\(fnName, fnArgs, \(\) => executeAiTool\(fnName, fnArgs, \{/);
  assert.match(body, /toolGroups: toolKit\.groups\(\)/);
  assert.match(S, /const SYS_NOW = `Current date and time: /);
  assert.match(S, /const SYS_BASE = SYS_NOW \+/);
  // Bit's roasts spend Sparks only through the user's daily number.
  const roast = S.slice(S.indexOf("reqPath === '/api/vitals/roast'"), S.indexOf("reqPath === '/api/log'"));
  assert.match(roast, /text = await roastSparks\.spend\(petCfg\.roastSparksCap, async \(\) => \{[\s\S]{0,200}aiXenon\.oneShot\(/);
  assert.equal(roast.split('aiXenon.').length, 2, 'aiXenon only inside the capped spend');
  for (const route of ["'/api/ai/summarize'", "'/api/disk/advisor'"]) {
    const i = S.indexOf('reqPath === ' + route);
    assert.match(S.slice(i, i + 12000), /aiXenon\.oneShot\(/, route);
  }
  // The settings field is normalized on both sides.
  assert.match(S, /xenonModel: aiXenon\.sanitizeModel\(source\.xenonModel\)/);
  assert.match(read('../js/settings/settings.js'), /xenonModel: \['haiku', 'sonnet', 'opus'\]\.includes\(value\.xenonModel\)/);
  assert.match(S, /xenonEffort: aiXenon\.sanitizeEffort\(source\.xenonEffort\)/);
  assert.match(read('../js/settings/settings.js'), /xenonEffort: \['low', 'medium', 'high'\]\.includes\(value\.xenonEffort\) \? value\.xenonEffort : 'medium'/);
  assert.match(S, /model: settings && settings\.xenonModel, effort: settings && settings\.xenonEffort,/, 'the level reaches the turn');
  // Settings shows the level beside the model and saves what is picked.
  const html = read('../index.html');
  assert.match(html, /id="settings-xenon-effort"[^>]*onchange="XenonCreditsSettings\.onEffortSelect\(this\.value\)"/);
  assert.ok(html.indexOf('settings-xenon-model') < html.indexOf('settings-xenon-effort'));
  const ui = read('../js/ai/ai-xenon-settings.js');
  assert.match(ui, /fillSelect\('settings-xenon-effort', EFFORTS, 'settings_xenon_effort_', currentEffort\(\)\)/);
  assert.match(ui, /hubSettings = normalizeSettings\(\{ \.\.\.hubSettings, xenonEffort: value \}\);\n\s*saveHubSettings\(\);/);
  const i18n = appStringsSource();
  for (const k of ['settings_xenon_effort', 'settings_xenon_effort_hint', 'settings_xenon_effort_low', 'settings_xenon_effort_medium', 'settings_xenon_effort_high']) {
    assert.equal((i18n.match(new RegExp('^\\s+' + k + ': ', 'gm')) || []).length, 11, k);
  }
});

test('the credits panel fits a phone: it may shrink and the long model names wrap', () => {
  const css = read('../components/SettingsModal/SettingsModal.css');
  assert.match(css, /#settings-xenon-panel \{ min-width: 0; \}/);
  assert.match(css, /#settings-xenon-panel :is\(\.cs-trigger, \.cs-option\) \{ white-space: normal;/);
});

test('on Xenon credits the hub design check joins the critique as things to consider', async () => {
  const dir = withPass();
  const calls = hub({
    '/ai/session': session,
    '/ai/audit': { ok: true, design: [
      { id: 'gradient-text', file: 'style.css', message: 'Text filled with a gradient.', fix: 'Use one solid colour.', severity: 'warn' },
      { id: 'x', file: 'a.js' },
    ] },
  });
  const advice = await X.designAdvice(dir, 'CODE-1');
  assert.deepEqual(advice, [{ severity: 'consider', where: 'design: style.css', problem: 'Text filled with a gradient.', hint: 'Use one solid colour.' }]);
  assert.deepEqual(calls[1].body, { code: 'CODE-1', token: 'tok-1' });

  // A hub that cannot answer leaves the app's critique as it was.
  hub({ '/ai/session': session, '/ai/audit': { ok: false, error: 'rate_limited' } });
  assert.deepEqual(await X.designAdvice(dir, 'CODE-1'), []);

  const { addConsiderations } = require('../ai/ai-preset-critique.js');
  const own = { fix: 1, consider: 0, findings: [{ severity: 'fix', where: 'a', problem: 'p' }] };
  const merged = addConsiderations(own, advice);
  assert.equal(merged.fix, 1);
  assert.equal(merged.consider, 1);
  assert.equal(merged.findings[0].severity, 'fix');
  assert.equal(merged.findings[1].where, 'design: style.css');
  const many = addConsiderations({ fix: 0, consider: 0 }, Array(25).fill(advice[0]));
  assert.equal(many.findings.length, 20);
  assert.equal(many.more, 5);
  assert.equal(addConsiderations(own, []), own);

  // Only the credits provider asks the hub, and only for a code that was built.
  const S = engineSource();
  const at = S.indexOf("} else if (fnName === 'create_preset') {");
  const branch = S.slice(at, S.indexOf('} else if', at + 10));
  assert.match(branch, /if \(provider === 'xenon' && out\.code\) \{\s+fnResult\.critique = addConsiderations\(fnResult\.critique, await aiXenon\.designAdvice\(DATA_DIR, out\.code\)\);/);
});

test('voice on credits is heard by local whisper, never sent to Gemini', () => {
  const S = engineSource();
  const stop = S.slice(S.indexOf("reqPath === '/api/stt/stop'"), S.indexOf("reqPath === '/api/ai/cli/mcp'"));
  assert.match(stop, /sttProvider === 'xenon'[^\n]*\) \{\n\s+process\.stdout\.write\(`\[STT\] Local whisper/);
  const transcribe = S.slice(S.indexOf("reqPath === '/api/transcribe'"));
  assert.match(transcribe.slice(0, 3000), /tProvider === 'xenon'/);
  // The spoken answer uses the local voice too.
  assert.match(S, /const useLocal = [^\n]*provider === 'xenon'/);
});

test('settings, changelog and the assistant quote the same creation costs and levels', () => {
  const it = appStrings().it;
  const log = read('../../CHANGELOG.md');
  const card = require('../ai/ai-knowledge.js').TOPICS.find((t) => t.id === 'ai-credits').body;
  assert.equal(it.settings_xenon_model_opus, 'Il più bravo: un widget costa circa 150 Scintille');
  assert.equal(it.settings_xenon_model_sonnet, 'Bravo: un widget costa circa 80 Scintille');
  assert.equal(it.settings_xenon_effort_high, 'Approfondito: più curato, circa il doppio di Scintille e di tempo');
  for (const [lang, text] of textsOf('settings_xenon_effort_low')) assert.doesNotMatch(text, /meno Scintille|fewer Sparks|meno crediti|fewer credits/, lang + ': Light does not promise savings it does not deliver');
  for (const text of [log, card]) {
    assert.match(text, /Sonnet \(balanced, about 80\) or Opus \(the most accurate, about 150\)/);
    assert.match(text, /Thorough gives a more polished result for about twice the Sparks and the time/);
    assert.match(text, /The creation arrives at every level/);
  }
});

// The "enough for about N widgets" line divides by these figures: they must be
// the ones every language quotes, or the two sentences contradict each other.
test('the widget count uses the same costs the model names quote, in every language', () => {
  const src = read('../js/store-supporters/xenon-credits.js');
  const cost = JSON.parse(src.match(/const WIDGET_COST = (\{[^}]+\})/)[1].replace(/(\w+):/g, '"$1":'));
  for (const model of ['haiku', 'sonnet', 'opus']) {
    const lines = textsOf('settings_xenon_model_' + model);
    assert.equal(lines.length, 11, model + ' is quoted in 11 languages');
    for (const [lang, line] of lines) assert.match(line, new RegExp('(^|\\D)' + cost[model] + '(\\D|$)'), lang + ': ' + model + ' costs ' + cost[model] + ': ' + line);
  }
  const low = Number(read('../js/store-supporters/xenon-credits.js').match(/const LOW_CREDITS = (\d+)/)[1]);
  assert.equal(low, cost.sonnet, 'the low warning comes before one Sonnet widget is out of reach');
});

test('"use Opus and make it" switches mid-turn: the hand-over reads the choice the tool just saved', async () => {
  const dir = withPass();
  let round = 0;
  const calls = hub({
    '/ai/session': session,
    '/ai/messages': (b) => {
      round++;
      if (round === 1) return reply([{ type: 'tool_use', id: 'h1', name: 'set_creation_model', input: { model: 'opus', effort: 'high' } }], 'tool_use');
      if (round === 2) return reply([{ type: 'tool_use', id: 'h2', name: 'create_widget', input: {} }], 'tool_use');
      const done = b.messages.some((m) => Array.isArray(m.content) && m.content.some((k) => k.type === 'tool_result' && k.tool_use_id === 'o1'));
      return done ? reply([{ type: 'text', text: 'Done' }]) : reply([{ type: 'tool_use', id: 'o1', name: 'create_widget', input: {} }], 'tool_use');
    },
  });
  const chosen = { model: 'sonnet', effort: 'medium' };
  await X.chat({
    dataDir: dir, model: 'sonnet', effort: 'medium', creation: () => chosen, history, systemText: 's',
    geminiTools: ['set_creation_model', 'create_widget'].map((name) => ({ name, description: 'd', parameters: { type: 'OBJECT', properties: {} } })),
    executeTool: async (name, args) => { if (name === 'set_creation_model') Object.assign(chosen, args); return { fnResult: { ok: true }, clientActions: [] }; },
  });
  const rounds = calls.filter((c) => c.path === '/ai/messages').map((c) => c.body);
  assert.deepEqual(rounds.map((b) => b.model), ['haiku', 'haiku', 'opus', 'opus']);
  for (const b of rounds.slice(2)) {
    assert.equal(b.effort, 'high');
    assert.equal(b.max_tokens, X.CREATION_MAX_TOKENS.high);
  }
});

test('the creation-model tool is credits-only, validated, saved under the settings lock and announced', () => {
  const server = engineSource();
  assert.match(server, /\{ name: 'set_creation_model', description: 'Sparks \(Bit credits\) only:/);
  const at = server.indexOf("} else if (fnName === 'set_creation_model') {");
  assert.ok(at > 0);
  const handler = server.slice(at, server.indexOf("} else if (fnName === 'get_football_scores')", at));
  assert.match(handler, /if \(provider !== 'xenon'\)/);
  assert.match(handler, /aiXenon\.MODELS\.includes\(model\)/);
  assert.match(handler, /aiXenon\.EFFORTS\.includes\(effort\)/);
  assert.match(handler, /withHubSettingsLock\(/);
  assert.match(handler, /rev: nextSettingsRev\(cur\.rev\)/);
  assert.match(handler, /broadcastSSE\('settings', \{ rev: saved\.rev \}\)/);
  assert.match(server, /creation: \(\) => \(\{ model: _serverHubSettings\.xenonModel, effort: _serverHubSettings\.xenonEffort \}\),/);
});

test('a refused answer reaches the chat by name, with what the turn already made', async () => {
  const dir = withPass();
  let round = 0;
  hub({
    '/ai/session': session,
    '/ai/messages': () => (++round === 1 ? reply([{ type: 'tool_use', id: 'a', name: 'get_stats', input: {} }], 'tool_use') : reply([], 'refusal')),
  });
  const made = { type: 'place' };
  await assert.rejects(
    X.chat({ dataDir: dir, model: 'opus', history, systemText: 's', executeTool: async () => ({ fnResult: {}, clientActions: [made] }) }),
    (e) => e.code === 'refused' && e.clientActions[0] === made,
  );
});

test('the chat explains a refusal in every language and forgets the request that caused it', () => {
  const errors = read('../js/ai/providers-and-errors.js');
  const format = errors.slice(errors.indexOf('function _aiFormatApiError'), errors.indexOf('\nfunction _aiLog'));
  const say = new Function('t', '_aiFormatXenonError', `${format}; return _aiFormatApiError;`)((k) => k, (c) => 'xenon:' + c);
  for (const m of ['ai_refused', 'xenon_refused']) assert.equal(say(new Error(m)), 'ai_refused');
  assert.equal(say(new Error('xenon_busy')), 'xenon:busy');
  assert.equal((appStringsSource().match(/\bai_refused:/g) || []).length, 11, 'every app language');

  // The late answer (turns.js) runs as written: the refused request goes, any other error leaves it.
  const turns = read('../js/ai/turns.js');
  const from = turns.indexOf('function _aiApplyLateAnswer');
  const late = turns.slice(from, turns.indexOf('\n}', from) + 2);
  const left = (error) => new Function('error', `
    const window = {}, t = (k) => k, aiConversationHistory = [{ role: 'user' }, { role: 'model' }, { role: 'user' }];
    const _aiAppendBubble = () => {}, _aiFormatApiError = () => '', _aiFollowNoCode = () => {}, _aiOutOfSparks = () => false;
    ${late}
    _aiApplyLateAnswer({ error }, false);
    return aiConversationHistory.length;
  `)(error);
  assert.equal(left('xenon_refused'), 2);
  assert.equal(left('ai_refused'), 2);
  assert.equal(left('xenon_busy'), 3);
  assert.match(read('../js/ai/send-message.js'), /if \(refused && [^\n]*aiConversationHistory\.pop\(\)/);
});

test('an answer about the trial\'s code never marks the code bought in the meantime', async () => {
  const dir = withPass();
  let answerTrial;
  let first = true;
  hub({
    '/ai/session': () => ({ ...session, token: first ? 'tok-1' : 'tok-2' }),
    '/ai/balance': () => {
      if (!first) return { ok: true, balance: 500 };
      return new Promise((r) => { answerTrial = () => r({ ok: true, balance: 20, welcomeUntil: 2e9 }); });
    },
  });
  const slow = X.onWelcome(dir);
  while (!answerTrial) await new Promise((r) => setTimeout(r, 1));
  first = false;
  X._reset();                       // another code is saved: the session starts again
  assert.equal(await X.onWelcome(dir), false);
  answerTrial();
  await slow;
  assert.equal(await X.onWelcome(dir), false);
});

test('a code bought while the hub is still being asked about the trial\'s ends the free week at once', async () => {
  const dir = withPass();
  let answerTrial;
  let code = '';
  hub({
    '/ai/session': (body) => { code = body.code; return { ...session, token: `tok-${body.code}` }; },
    '/ai/balance': () => (code === CODE
      ? new Promise((r) => { answerTrial = () => r({ ok: true, balance: 20, welcomeUntil: 2e9 }); })
      : { ok: true, balance: 500 }),
  });
  const asked = X.onWelcome(dir);
  while (!answerTrial) await new Promise((r) => setTimeout(r, 1));
  writeFileSync(join(dir, 'supporter-code.json'), JSON.stringify({ code: OTHER }));
  answerTrial();
  assert.equal(await asked, false);
});
