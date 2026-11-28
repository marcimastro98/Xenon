// Where the person's own Bit stands on the dashboard (js/bit-companion/bar-pick.js): a picture of the full
// top bar and one of the minimal bar, each with the Bit drawn live in its place by the clock, and Hidden.
// A picture is the place and the bar at once. The pictures come from tools/bit-bar-shots/shoot.mjs, shot on
// the site's demo (invented data); they ship in every update zip. Every value here is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';
import { makeDom } from './mini-dom.mjs';
import { CUT, STYLES, WIDTH, sameSpot, spotIn, spotsOf } from '../../tools/bit-bar-shots/shoot.mjs';

const SERVER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(SERVER, 'assets', 'bit');
const PICK = readFileSync(path.join(SERVER, 'js', 'bit-companion', 'bar-pick.js'), 'utf8');
const MAX_BYTES = 16 * 1024;

/** A WebP's size from its VP8X header (the tool writes that kind): width and height, less one, 24 bits each. */
function webpSize(file) {
  const b = readFileSync(file);
  assert.equal(b.toString('latin1', 0, 4), 'RIFF', file);
  assert.equal(b.toString('latin1', 8, 12), 'WEBP', file);
  assert.equal(b.toString('latin1', 12, 16), 'VP8X', file);
  return { width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 };
}

// The cards once carried .bitc-bar, the class of the room's thin progress bars (BitCompanion.css): 4 px high,
// cut off, so on the birth stage and in the room they showed as two empty lines (27 Nov 2026).
test("the classes it makes are its own: no style of the room's draws them as something else", () => {
  const made = [...PICK.matchAll(/makeEl\('\w+', '([\w -]+)'/g)].flatMap((m) => m[1].split(' ')).filter((c) => c.startsWith('bitc-bar'));
  assert.ok(made.includes('bitc-bar-card') && made.includes('bitc-bar-img'), String(made));
  const room = readFileSync(path.join(SERVER, 'components', 'BitCompanion', 'BitCompanion.css'), 'utf8');
  for (const c of made) assert.doesNotMatch(room, new RegExp(`\\.${c}(?![\\w-])`), `${c} is styled by the room too`);
});

test('a picture for each bar, light, as wide as the tool keeps it and of the shape the styles give it', () => {
  assert.deepEqual(readdirSync(DIR).sort(), STYLES.map((s) => `bar-${s}.webp`).sort(), 'nothing missing, nothing else');
  const css = readFileSync(path.join(SERVER, 'components', 'BitCompanion', 'BitBars.css'), 'utf8');
  const [, w, h] = css.match(/\.bitc-bar-img \{[^}]*aspect-ratio: (\d+) \/ (\d+);/);
  for (const style of STYLES) {
    const file = path.join(DIR, `bar-${style}.webp`);
    assert.ok(statSync(file).size <= MAX_BYTES, `${style} is ${statSync(file).size} bytes`);
    const size = webpSize(file);
    assert.equal(size.width, WIDTH, style);
    assert.equal(size.height, Math.round((WIDTH * CUT.h) / CUT.w), `${style}: the cut, scaled`);
    assert.deepEqual([size.width, size.height], [+w, +h], `${style}: the picture keeps its place before it loads`);
  }
});

test("Bit's place in each picture: the tool reads it off bar-pick.js and measures it the same way", () => {
  const spots = spotsOf(PICK);
  assert.deepEqual(Object.keys(spots).sort(), [...STYLES].sort());
  for (const s of STYLES) for (const k of ['x', 'y', 'w']) assert.ok(spots[s][k] > 0 && spots[s][k] < 1, `${s} ${k}`);
  assert.deepEqual(spotIn({ left: 431, top: 21, width: 34, height: 32 }), { x: 0.35, y: 0.385, w: 0.027 });
  assert.ok(sameSpot(spots.full, { x: 0.352, y: 0.383, w: 0.027 }), 'a pixel off is the same place');
  assert.ok(!sameSpot(spots.full, spots.minimal), 'the two bars put it in different places');
  assert.ok(!sameSpot(spots.full, undefined));
});

function rig({ settings = {}, prefs = { place: 'topbar' }, saves = true } = {}) {
  const dom = makeDom();
  const { document } = dom;
  document.head = document.createElement('head');
  const state = { prefs: { ...prefs } };
  const calls = { bars: [], saves: [], mounts: [], picked: [] };
  const ctx = {
    document, console, Object, Array, String, Promise,
    hubSettings: settings,
    updateTopbarStyle: (style) => { calls.bars.push(style); settings.topbarStyle = style; if (settings.dashboardLayout) settings.dashboardLayout.topbarHidden = false; },
    makeEl: (tag, cls, text) => {
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text != null) n.textContent = text;
      return n;
    },
    BitApp: {
      TILE_HOLD: ['overlay-frozen', 'ambient-idle'],
      state: () => state,
      personal: () => ({ seed: 'made-up' }),
      mount: (host, opts) => calls.mounts.push({ host, opts }),
    },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(PICK, ctx, { filename: 'bar-pick.js' });
  const h = { say: (k) => k, signal: undefined };
  const setPref = async (patch) => { calls.saves.push({ ...patch }); if (saves) Object.assign(state.prefs, patch); };
  const box = ctx.BitBarPick.build(state.prefs, h, { title: 'mybit_in_dashboard', setPref, picked: (v) => calls.picked.push(v) });
  const btn = (v) => box.querySelectorAll('[data-value]').find((b) => b.dataset.value === v);
  const pressed = () => box.querySelectorAll('[data-value]').filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.value);
  const note = () => box.querySelector('.bitc-bars-note');
  const settle = () => new Promise((r) => setImmediate(r));
  return { ctx, document, box, btn, pressed, note, calls, state, settle };
}

test('the pictures: the bar it stands in is pressed, each draws this Bit live in its place, its styles come once', () => {
  const r = rig({ settings: { topbarStyle: 'full' } });
  assert.equal(r.box.getAttribute('role'), 'group');
  assert.equal(r.box.getAttribute('aria-label'), 'mybit_in_dashboard');
  assert.deepEqual(r.box.querySelectorAll('[data-value]').map((b) => b.dataset.value), ['full', 'minimal', 'off']);
  assert.deepEqual(r.pressed(), ['full']);
  assert.equal(r.note().hidden, true);
  assert.equal(r.btn('minimal').querySelector('.bitc-bar-name').textContent, 'mybit_bar_minimal');
  assert.equal(r.btn('full').querySelector('img').src, 'assets/bit/bar-full.webp');
  assert.equal(r.btn('full').querySelector('img').alt, '', 'the name under it says what it is');
  const spot = r.btn('minimal').querySelector('.bitc-bar-bit');
  assert.deepEqual(['x', 'y', 'w'].map((k) => spot.style.getPropertyValue(`--bitc-bar-${k}`)), ['0.302', '0.344', '0.027']);
  assert.equal(r.calls.mounts.length, 2, 'a live Bit in each picture');
  assert.deepEqual([...r.calls.mounts[0].opts.hold], ['ambient-idle'], 'it keeps moving while the dashboard rests behind the room');
  r.ctx.BitBarPick.build({ place: 'off' }, { say: (k) => k }, { title: 't', setPref: async () => {} });
  assert.equal(r.document.head.children.filter((n) => n.href === 'components/BitCompanion/BitBars.css').length, 1);
});

test('a hidden bar: no picture pressed and a line that says so, until a picture brings the bar back', async () => {
  const r = rig({ settings: { topbarStyle: 'minimal', dashboardLayout: { topbarHidden: true } } });
  assert.equal(r.ctx.BitBarPick.barNow(), 'none');
  assert.deepEqual(r.pressed(), []);
  assert.equal(r.note().hidden, false);
  assert.equal(r.note().textContent, 'mybit_bar_hidden');
  r.btn('minimal').click();
  await r.settle();
  assert.deepEqual(r.calls.bars, ['minimal'], 'the same bar, shown again');
  assert.deepEqual(r.calls.saves, [], 'it was in the bar already');
  assert.deepEqual(r.pressed(), ['minimal']);
  assert.equal(r.note().hidden, true);
  assert.deepEqual(r.calls.picked, ['minimal']);
});

test('a picture switches the bar first, then saves the place; Hidden only saves', async () => {
  const r = rig({ settings: { topbarStyle: 'minimal' }, prefs: { place: 'off' } });
  assert.deepEqual(r.pressed(), ['off']);
  r.btn('full').click();
  await r.settle();
  assert.deepEqual(r.calls.bars, ['full']);
  assert.deepEqual(r.calls.saves, [{ place: 'topbar' }]);
  assert.deepEqual(r.pressed(), ['full']);
  r.btn('off').click();
  await r.settle();
  assert.deepEqual(r.calls.bars, ['full'], 'the bar stays as it is');
  assert.deepEqual(r.calls.saves, [{ place: 'topbar' }, { place: 'off' }]);
  assert.deepEqual(r.pressed(), ['off']);
  assert.deepEqual(r.calls.picked, ['full', 'off']);
});

test('a place the server did not keep: nothing moves on, the old answer stays pressed', async () => {
  const r = rig({ settings: { topbarStyle: 'minimal' }, prefs: { place: 'off' }, saves: false });
  r.btn('minimal').click();
  await r.settle();
  assert.deepEqual(r.calls.saves, [{ place: 'topbar' }]);
  assert.deepEqual(r.pressed(), ['off']);
  assert.deepEqual(r.calls.picked, [], 'the talk waits; setPref already said why');
});
