// The page's side of a widget's socket to a program on this PC (js/custom-widget/socket-relay.js): large
// messages are taken from the engine and reach the frame in the order they were said; sends leave one at a time.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';

const RELAY = readFileSync(new URL('../js/custom-widget/socket-relay.js', import.meta.url), 'utf8');
const tick = () => new Promise((r) => setTimeout(r, 0));

async function page(answer) {
  const sandbox = { URL, Map, Promise, Array, Object, Number, String, JSON, setInterval: () => 1, clearInterval() {}, AbortSignal: { timeout: (ms) => ({ ms }) } };
  sandbox.window = sandbox;
  vm.runInNewContext(RELAY, sandbox);
  const { relay, onEvent } = sandbox.CustomWidgetSocketRelay;
  const entry = { pkgId: 'vis', frame: { isConnected: true } };
  const asked = [];
  const limits = [];
  const posted = [];
  const api = (_path, opts) => {
    const body = JSON.parse(opts.body);
    asked.push(body);
    limits.push(opts.signal?.ms);
    if (body.op === 'open') return Promise.resolve({ ok: true, socket: 'ls_1' });
    return Promise.resolve(answer ? answer(body) : { ok: true });
  };
  const post = (_entry, m) => posted.push(m);
  const ask = (msg) => relay(entry, { localPorts: [8111] }, msg, post, api);
  await ask({ op: 'open', id: 1, url: 'ws://localhost:8111/' });
  posted.length = 0;
  asked.length = 0;
  limits.length = 0;
  return { ask, asked, limits, posted, say: (e) => onEvent({ pkg: 'vis', socket: 'ls_1', event: 'message', ...e }) };
}

test('a small message reaches the frame at once', async () => {
  const p = await page();
  p.say({ data: 'hi' });
  assert.deepEqual(p.posted.map((m) => [m.type, m.event, m.data, m.binary]), [['socket_event', 'message', 'hi', false]]);
});

test('what comes after a large message waits for it, the close too, and one request brings all that wait', async () => {
  let bring;
  const p = await page((body) => (body.op === 'take' ? new Promise((r) => { bring = r; }) : { ok: true }));
  p.say({ ref: 1 });
  p.say({ data: 'after' });
  p.say({ ref: 2 });
  p.say({ event: 'close', reason: 'closed' });
  assert.deepEqual(p.posted, []);
  bring({ ok: true, messages: [{ ref: 1, data: 'big' }, { ref: 2, data: 'AAAA', binary: true }] });
  await tick();
  assert.deepEqual(p.posted.map((m) => [m.event, m.data, m.binary]), [['message', 'big', false], ['message', 'after', false], ['message', 'AAAA', true], ['close', undefined, false]]);
  assert.equal(p.asked.filter((b) => b.op === 'take').length, 1);
});

test('a large message the engine let go is skipped, and an engine that does not answer stops nothing', async () => {
  const answers = [{ ok: true, messages: [{ ref: 2, data: 'second' }] }, null];
  const p = await page((body) => (body.op === 'take' ? answers.shift() : { ok: true }));
  for (const e of [{ ref: 1 }, { ref: 2 }, { ref: 3 }, { data: 'end' }]) p.say(e);
  await tick();
  assert.deepEqual(p.posted.map((m) => m.data), ['second', 'end']);
});

test('sends leave one at a time, so they arrive in order', async () => {
  const waiting = [];
  const p = await page((body) => (body.op === 'send' ? new Promise((r) => waiting.push(r)) : { ok: true }));
  p.ask({ op: 'send', id: 2, socket: 'ls_1', data: 'on' });
  p.ask({ op: 'send', id: 3, socket: 'ls_1', data: 'off' });
  await tick();
  assert.deepEqual(p.asked.map((b) => b.data), ['on']);
  waiting.shift()({ ok: true });
  await tick();
  assert.deepEqual(p.asked.map((b) => b.data), ['on', 'off']);
  assert.ok(p.limits.every((ms) => ms > 0), 'an answer that never comes ends by itself, and the next one leaves');
});

test('a widget that closed its socket hears nothing more', async () => {
  let bring;
  const p = await page((body) => (body.op === 'take' ? new Promise((r) => { bring = r; }) : { ok: true }));
  p.say({ ref: 1 });
  p.say({ data: 'late' });
  await p.ask({ op: 'close', id: 4, socket: 'ls_1' });
  bring({ ok: true, messages: [{ ref: 1, data: 'big' }] });
  await tick();
  assert.deepEqual(p.posted.map((m) => m.type), ['socket_result']);
});
