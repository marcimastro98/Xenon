// A package's parts outside the dashboard (server/js/presets/bundle-extras.js): what "Create a
// package" offers from this PC, what it packs, and how an import applies them, each through
// the server path that checks it. Bit is never given clothes: only owned items are worn.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';

// Values from the page's realm, compared as plain data.
const plain = (v) => JSON.parse(JSON.stringify(v));
const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const CONTENTS = read('../js/presets/bundle-contents.js');
const EXTRAS = read('../js/presets/bundle-extras.js');
const LIGHTS = read('../js/presets/theme-lights.js');

// The page as far as the module sees it: a server that answers GETs from `answers` and
// records every POST.
function load({ answers = {}, layers = null, refuse = [] } = {}) {
  const posts = [];
  const fetch = async (url, opts = {}) => {
    const path = String(url);
    if (opts.method === 'POST') {
      const body = JSON.parse(opts.body);
      posts.push({ path, body });
      const ok = !refuse.includes(path);
      return { ok, json: async () => ({ ok }) };
    }
    const d = answers[path];
    return { ok: d !== undefined, json: async () => d };
  };
  const ctx = { fetch, SERVER: '', hubSettings: { layers }, console, atob, TextDecoder };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(CONTENTS, ctx);
  ctx.LayersModel = { normalize: (l) => ({ widgets: (l && l.widgets) || [] }) };
  vm.runInContext(LIGHTS, ctx);
  vm.runInContext(EXTRAS, ctx);
  return { BX: ctx.BundleExtras, posts };
}

test('a placement is named by its spot and its width, as the layerPlace action names them', () => {
  const { BX } = load();
  assert.equal(BX.positionOf({ x: 0.8, y: 0.02, w: 0.18, h: 0.2 }), 'top-right');
  assert.equal(BX.positionOf({ x: 0.4, y: 0.4, w: 0.2, h: 0.2 }), 'center');
  assert.equal(BX.positionOf({ x: 0.02, y: 0.4, w: 0.1, h: 0.2 }), 'left');
  assert.equal(BX.positionOf({ x: 0.4, y: 0.8, w: 0.2, h: 0.15 }), 'bottom');
  assert.equal(BX.sizeOf({ w: 0.2 }), 'medium');
  assert.equal(BX.sizeOf({ w: 0.35 }), 'large');
  assert.equal(BX.sizeOf({ w: 0.02 }), 'button');
});

test('what this PC could pack: its desktop, a pump screen it set up, and what Bit wears', async () => {
  const layers = { widgets: [
    { kind: 'tile', widget: 'weather', surface: 'desktop', rect: { x: 0.8, y: 0, w: 0.2, h: 0.2 }, show: 'always' },
    { kind: 'sdk', pkg: 'neon-clock', surface: 'overlay', rect: { x: 0.4, y: 0.8, w: 0.3, h: 0.2 }, show: 'gaming' },
    { kind: 'tile', widget: 'media', surface: 'desktop', rect: { x: 0, y: 0, w: 0.2, h: 0.2 }, show: 'always', instance: 'k1' },
    { kind: 'tile', widget: 'clock', surface: 'dashboard', rect: { x: 0, y: 0, w: 0.2, h: 0.2 }, show: 'always' },
  ] };
  const answers = {
    '/pump': { ok: true, screens: { a: { set: false, base: { face: 'sensors' } }, b: { set: true, name: 'Pump', base: { face: 'clock', style: 'digital' } } } },
    '/api/bit': { worn: ['topHat', 'bad id'], owned: ['topHat'] },
  };
  const { BX } = load({ answers, layers });
  const cand = await BX.candidates();
  assert.deepEqual(plain(cand.desktop.map((p) => [p.widget, p.sdk, p.position, p.size])), [['weather', false, 'top-right', 'medium'], ['neon-clock', true, 'bottom', 'large']]);
  assert.deepEqual(JSON.parse(JSON.stringify(cand.pump)), { base: { face: 'clock', style: 'digital' } });
  assert.deepEqual([...cand.outfit], ['topHat']);

  // A Store widget on the desktop travels only with its package in the code.
  const without = BX.build({ desktop: true }, cand, []);
  assert.deepEqual(plain(without.desktop.map((p) => p.widget)), ['weather']);
  assert.equal('sdk' in without.desktop[0], false);
  const all = BX.build({ desktop: true, pump: true, outfit: true }, cand, ['neon-clock']);
  assert.deepEqual(plain(all.desktop.map((p) => p.widget)), ['weather', 'neon-clock']);
  assert.ok(all.pump && all.outfit);
  assert.deepEqual(plain(BX.build({}, cand, [])), {});
});

test('an import applies each part through its own server path, and dresses Bit only in what it owns', async () => {
  const answers = { '/pump': { screens: { p1: {}, p2: {} } }, '/api/bit': { owned: ['topHat'] } };
  const { BX, posts } = load({ answers });
  const data = {
    icons: { manifest: { id: 'i' }, icons: [{ id: 'one' }] },
    desktop: [{ widget: 'weather', position: 'top-right' }],
    pump: { base: { face: 'clock' } },
    outfit: ['topHat', 'cape'],
  };
  const calls = [];
  const deps = { applyIcons: async (d) => { calls.push(d.manifest.id); return true; }, applySounds: async () => true };
  const res = await BX.apply(data, null, deps);
  assert.deepEqual(calls, ['i']);
  assert.deepEqual(posts.map((p) => p.path), ['/actions/run', '/pump', '/pump', '/api/bit/wear']);
  assert.equal(posts[0].body.type, 'layerPlace');
  assert.equal(posts[0].body.widget, 'weather');
  assert.deepEqual(plain(posts.slice(1, 3).map((p) => p.body.screen)), ['p1', 'p2']);
  assert.deepEqual(plain(posts[3].body), { worn: ['topHat'] });
  assert.deepEqual({ ...res.counts }, { icons: 1, desktop: 1, pump: 2, outfit: 1 });
  assert.equal(res.any, true);
});

test('a part the person switched off, or clothes Bit does not have, change nothing', async () => {
  const { BX, posts } = load({ answers: { '/pump': { screens: { p1: {} } }, '/api/bit': { owned: [] } } });
  const data = { desktop: [{ widget: 'weather' }], pump: { base: { face: 'clock' } }, outfit: ['cape'] };
  const res = await BX.apply(data, null, { choose: { desktop: false, pump: false }, applyIcons: async () => true, applySounds: async () => true });
  assert.deepEqual(posts, []);
  assert.equal(res.any, false);
});

test('a refused placement is not counted as done', async () => {
  const { BX } = load({ refuse: ['/actions/run'] });
  const res = await BX.apply({ desktop: [{ widget: 'weather' }] }, null, { applyIcons: async () => false, applySounds: async () => false });
  assert.equal(res.any, false);
});

test("a package's pump styles are read from their packed manifests, so the import window can offer the pump", () => {
  const { BX } = load();
  const packed = (manifest) => ({ id: 'w', payload: { files: [{ path: 'manifest.json', data: Buffer.from(JSON.stringify(manifest)).toString('base64') }] } });
  assert.deepEqual(plain(BX.pumpStyleShapes([packed({ name: 'Dial 黒鉄', pumpStyle: true, pump: ['round', 'wide', 'hexagon'] })])), ['round', 'wide'], 'only real shapes, a name in any script');
  assert.deepEqual(plain(BX.pumpStyleShapes([packed({ pumpStyle: true, pump: true })])), ['round', 'square'], 'true is round and square');
  assert.deepEqual(plain(BX.pumpStyleShapes([packed({ pump: ['round'] }), packed({ pumpStyle: 'yes', pump: true })])), [], 'a pump face that is not a style, or a style said wrong, is not one');
  const broken = { id: 'b', payload: { files: [{ path: 'manifest.json', data: '%%%' }] } };
  assert.deepEqual(plain(BX.pumpStyleShapes([broken, { id: 'n' }, null])), [], 'nothing readable, nothing offered');
  assert.deepEqual(plain(BX.pumpStyleShapes(undefined)), []);
});

test("the lights take a package's theme only when the person ticked it", async () => {
  const lighting = { animation: { style: 'lava', color: '#ff3d1f', speed: 80 }, manualColor: '', deviceModes: {} };
  const deps = { applyIcons: async () => true, applySounds: async () => true };
  const data = { theme: { accent: '#c3132e' } };
  const quiet = load({ answers: { '/settings': { settings: { lighting } } } });
  await quiet.BX.apply(data, null, { ...deps });
  await quiet.BX.apply(data, null, { ...deps, choose: { pump: true } });
  assert.deepEqual(quiet.posts, [], 'no choice, or a window without the row: the lights stay as they are');
  const ticked = load({ answers: { '/settings': { settings: { lighting } } } });
  await ticked.BX.apply(data, null, { ...deps, choose: { lights: true } });
  assert.equal(ticked.posts.length, 1);
  assert.equal(ticked.posts[0].path, '/api/lighting/effects');
  assert.equal(ticked.posts[0].body.animation.color, '#c3132e');
});
