// GET /capture/monitors (screens/routes-monitors.js): the screens the Deck editor's
// Record key can name, by the id the capture engine gives each one. Pinned here: only
// what the engine said, checked; no engine or a failed list is an answer, not a throw.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createMonitorsRead } = require('../screens/routes-monitors.js');

function ask(host) {
  const sent = [];
  return createMonitorsRead(host)(null, null, { json: (v) => sent.push(v) }).then(() => sent);
}
const engine = (reply) => ({ available: () => true, request: async (cmd) => (cmd === 'monitors' ? reply : { ok: false }) });

test('the screens the engine lists, with an id, a name for people and a size', async () => {
  const sent = await ask(engine({ ok: true, monitors: [
    { index: 0, id: 'DP-1', name: 'DP-1', primary: true, width: 2560, height: 1440, x: 0, y: 0, hdr: false },
    { index: 1, id: '00000000-0000-4000-8000-00000000000A', name: 'Monitor B', width: 1920, height: 1080 },
  ] }));
  assert.deepEqual(sent, [{ ok: true, monitors: [
    { id: 'DP-1', name: 'DP-1', width: 2560, height: 1440, primary: true },
    { id: '00000000-0000-4000-8000-00000000000A', name: 'Monitor B', width: 1920, height: 1080, primary: false },
  ] }]);
});

test('a screen without a usable id is left out: a key could not find it again', async () => {
  const [reply] = await ask(engine({ ok: true, monitors: [
    { index: 0, id: '', name: 'No id' },
    { index: 1, name: 'Missing id' },
    { index: 2, id: 'a\nb', name: 'Control character' },
    { index: 3, id: 'x'.repeat(257), name: 'Too long' },
    { index: 4, id: 'HDMI-1', name: 'n'.repeat(100), width: -5, height: 1.5 },
    null,
  ] }));
  assert.deepEqual(reply.monitors, [{ id: 'HDMI-1', name: 'n'.repeat(64), width: 0, height: 0, primary: false }]);
});

test('no engine, or an engine that fails, answers with an empty list and the reason', async () => {
  assert.deepEqual(await ask({ available: () => false, request: async () => { throw new Error('never asked'); } }),
    [{ ok: false, error: 'unavailable', monitors: [] }]);
  assert.deepEqual(await ask(engine({ ok: false, error: 'engine_failing' })), [{ ok: false, error: 'engine_failing', monitors: [] }]);
  assert.deepEqual(await ask(engine(null)), [{ ok: false, error: 'failed', monitors: [] }]);
  // An ok with no list is no answer: an empty list would make every saved screen read "disconnected".
  assert.deepEqual(await ask(engine({ ok: true })), [{ ok: false, error: 'failed', monitors: [] }]);
  const warn = console.warn;
  console.warn = () => {};
  try {
    assert.deepEqual(await ask({ available: () => true, request: async () => { throw new Error('boom'); } }),
      [{ ok: false, error: 'failed', monitors: [] }]);
  } finally { console.warn = warn; }
});
