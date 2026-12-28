// What is on the PC, as Bit reads it when asked (js/capabilities/catalog-pc.js, server/capabilities/pc-lists.js), and
// what the chat's starters know of it (server/ai/routes-starters.js). Games are invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { createCapabilities, aiFunctions } = require('../capabilities/index.js');
const { validateAction } = require('../js/deck/deck-actions.js');
const { FREE } = require('../paired/remote-actions.js');
const { picks } = require('../steam/picks.js');

const GB = 1024 ** 3;
const NOW = new Date(2026, 11, 28, 18);
const ago = (days) => NOW.getTime() - days * 86400e3;
const game = (id, name, over = {}) => ({ id, name, bytes: 40 * GB, playedAt: 0, installedAt: ago(90), ...over });

test('both lists are the AI\'s own: never a Deck key, and a phone may ask', () => {
  const { CAPABILITIES } = require('../js/capabilities/capability-catalog.js');
  for (const type of ['gameLibrary', 'topPrograms']) {
    const cap = CAPABILITIES.find((c) => c.type === type);
    assert.equal(cap.hidden, true);
    assert.equal(createCapabilities({}).probes()[cap.capability.requires], true);
    assert.deepEqual(validateAction({ type, evil: 1 }), { type });
    assert.ok(FREE.has(type), type);
  }
  const names = aiFunctions({}).map((f) => f.name);
  assert.ok(names.includes('get_installed_games') && names.includes('get_top_programs'));
});

test('the games: never opened and played apart, with what starts one, and no Steam said as it is', async () => {
  const library = async () => ({ dated: true, games: [
    game('1', 'Paper Lantern', { bytes: 12 * GB }), game('2', 'Copper Tide', { playedAt: new Date(2026, 10, 2, 21).getTime() }),
    game('3', 'Night Harbor', { bytes: 90.26 * GB }), game('4', 'Salt Road', { playedAt: new Date(2026, 11, 20, 9).getTime() }),
  ] });
  const run = (steam) => createCapabilities({ steam }).run({ type: 'gameLibrary' });
  assert.deepEqual(await run({ library }), {
    ok: true, total: 4,
    neverOpened: [{ id: '3', name: 'Night Harbor', gb: 90.3 }, { id: '1', name: 'Paper Lantern', gb: 12 }],
    played: [{ id: '4', name: 'Salt Road', gb: 40, lastPlayed: '2026-12-20' }, { id: '2', name: 'Copper Tide', gb: 40, lastPlayed: '2026-11-02' }],
  });
  assert.deepEqual(await run({ library: async () => null }), { ok: false, error: 'no_steam' });
  assert.equal((await run({ library: async () => ({ dated: false, games: [game('1', 'Paper Lantern')] }) })).undated, true);
  const many = await run({ library: async () => ({ dated: true, games: Array.from({ length: 300 }, (_, i) => game(String(i), `Game ${i}`)) }) });
  assert.deepEqual([many.total, many.neverOpened.length], [300, 40]);
});

test('the programs: the most memory and the most processor, in GB and percent', async () => {
  const processes = async () => ({ totalMB: 32768, usedMB: 20480, apps: [{ n: 'browser', c: 3, m: 9830 }, { n: 'editor', c: 0, m: 2048 }, { n: 'encoder', c: 41.5, m: 900 }] });
  assert.deepEqual(await createCapabilities({ processes }).run({ type: 'topPrograms' }), {
    ok: true, totalGb: 32, usedGb: 20,
    byMemory: [{ name: 'browser', gb: 9.6, pct: 30 }, { name: 'editor', gb: 2, pct: 6 }, { name: 'encoder', gb: 0.9, pct: 3 }],
    byCpu: [{ name: 'encoder', cpu: 41.5 }, { name: 'browser', cpu: 3 }],
  });
  assert.deepEqual(await createCapabilities({ processes: async () => null }).run({ type: 'topPrograms' }), { ok: false, error: 'unavailable' });
});

test('the games worth naming: nobody opened, left for months, the last one played', () => {
  const lib = { dated: true, games: [
    game('1', 'New today', { installedAt: ago(1) }), game('2', 'Never', { bytes: 9 * GB }), game('3', 'Never, bigger'),
    game('4', 'Left', { playedAt: ago(400) }), game('5', 'Left but tiny', { playedAt: ago(700), bytes: GB / 2 }), game('6', 'Last night', { playedAt: ago(1) }),
  ] };
  const p = picks(lib, NOW);
  assert.deepEqual([p.never.map((g) => g.id), p.left.map((g) => g.id), p.last.id], [['3', '2'], ['4'], '6']);
  assert.equal(picks({ ...lib, dated: false }, NOW), null);
  assert.equal(picks(null, NOW), null);
});

test('the starters\' address gives names and counts, never an id or a path', async () => {
  const { routes } = require('../ai/routes-starters.js');
  const said = [];
  await routes['GET /api/ai/starters']({}, {}, { json: (x) => said.push(x) });
  assert.deepEqual(Object.keys(said[0]).sort(), ['lights', 'ok', 'played', 'unopened']);
  const { remotePathAllowed } = require('../paired/remote-access.js');
  assert.equal(remotePathAllowed('/api/ai/starters', 'GET'), true);
});

test('every page with the Deck loads this catalog before the main one', () => {
  for (const page of ['../index.html', '../deck-popup.html', '../js/layers/layer-tiles.js']) {
    const src = readFileSync(new URL(page, import.meta.url), 'utf8');
    const at = src.indexOf('js/capabilities/catalog-pc.js');
    assert.ok(at > 0 && at < src.indexOf('js/capabilities/capability-catalog.js'), page);
  }
});
