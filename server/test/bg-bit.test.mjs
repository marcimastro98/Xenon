// A code background can show the person's own Bit (Bit's Christmas, Dec 2026): the app draws its
// clips in its look as letters on a palette (js/look/bg-bit.js) and posts them into the sandboxed
// frame, where the snippet reads them as `bit`. Only numbers and colours cross: the frame stays as
// closed as it was.
import { test } from 'node:test';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { buildSrcdoc } = require('../js/custom-bg.js');
const { pictureOf, wants, CLIPS } = require('../js/look/bg-bit.js');
const X = { bit: require('../../packages/core/src/bit.js'), bitCells: require('../../packages/core/src/bit-cells.js') };
const genome = require('../../packages/core/src/bit-genome.js');
const looks = require('../../packages/core/src/bit-look.js');
const wardrobe = require('../../packages/core/src/bit-wardrobe.js');

const SEEDS = ['3fa91c07d2b8e645', 'a1b2c3d4e5f60718', '0000000000000000', 'ffffffffffffffff', '5a5a5a5a5a5a5a5a'];
const OUTFITS = [[], ['scarf'], ['crown', 'scarf'], wardrobe.ITEMS.slice(0, 3).map((i) => i.id)];

test('every look gives a picture with at least idle, each clip on its own palette of 16', () => {
  for (const seed of SEEDS) for (const worn of OUTFITS) {
    const p = pictureOf(X, looks.lookOf(genome.decode(seed), { worn: wardrobe.outfit(worn) }), true);
    assert.ok(p && p.clips.idle, `${seed} ${worn}`);
    assert.equal(p.own, true);
    assert.deepEqual([p.fine.w, p.fine.h], [p.w * 2, p.h * 2]);
    assert.deepEqual(Object.keys(p.fine.clips), Object.keys(p.clips));
    for (const [sheet, id, clip] of [p, p.fine].flatMap((s) => Object.entries(s.clips).map(([k, c]) => [s, k, c]))) {
      assert.ok(CLIPS.includes(id));
      assert.ok(clip.pal.length >= 1 && clip.pal.length <= 16);
      assert.ok(clip.pal.every((c) => /^#[0-9a-f]{6}$/.test(c)));
      for (const f of clip.frames) {
        assert.ok(f.ms >= 16);
        assert.equal(f.rows.length, sheet.h);
        assert.ok(f.rows.every((r) => r.length === sheet.w && /^[.A-P]+$/.test(r)));
      }
    }
  }
});

test('what Bit wears keeps its half cells in `fine`, and its place', () => {
  const p = pictureOf(X, looks.lookOf(genome.decode(SEEDS[0]), { worn: wardrobe.outfit(['gamepad']) }), true);
  const [whole, fine] = [p.clips.idle.frames[0].rows, p.fine.clips.idle.frames[0].rows];
  const feet = (rows) => rows.findLastIndex((r) => /[A-P]/.test(r)) + 1;
  assert.equal(feet(fine), feet(whole) * 2);
  const halves = fine.some((row, y) => y % 2 === 0 && [...row].some((c, x) => x % 2 === 0 && (c !== row[x + 1] || c !== fine[y + 1][x])));
  assert.ok(halves, 'the gamepad has details smaller than a cell');
});

test('the classic Bit when there is no look, and nothing without the engine', () => {
  const p = pictureOf(X, undefined, false);
  assert.equal(p.own, false);
  assert.ok(p.clips.walk && p.clips.sleep);
  assert.equal(pictureOf({}, undefined, false), null);
});

test('only code that reads its Bit is sent one', () => {
  assert.ok(wants('function draw(c){if(!bit.ready)return;c.drawImage(x,0,0)}'));
  assert.ok(wants('var f = bit.clips.walk;'));
  assert.ok(!wants('// an 8-bit look\nfunction draw(c){}'));
  assert.ok(!wants(''));
});

// The frame's own script, run with a fake window, then sent a message as the host sends it.
function frameWith(code) {
  const doc = buildSrcdoc(code, {}, 30, false);
  const start = doc.indexOf('<script>') + '<script>'.length;
  const script = doc.slice(start, doc.indexOf('</scr' + 'ipt>', start));
  let rafs = [];
  const listeners = {};
  const canvas = { width: 0, height: 0, addEventListener() {}, getContext: () => ({ setTransform() {}, fillRect() {} }) };
  const seen = [];
  const win = {
    innerWidth: 800, innerHeight: 400, devicePixelRatio: 1,
    document: { getElementById: () => canvas, addEventListener() {}, hidden: false },
    addEventListener: (type, fn) => { listeners[type] = fn; },
    requestAnimationFrame: (cb) => { rafs.push(cb); return rafs.length; },
    cancelAnimationFrame: () => { rafs = []; },
    setTimeout: (fn) => { fn(); return 1; }, clearTimeout() {}, // the 3 s warm-up and the sleep between paints, now
    performance: { timeOrigin: 0, now: () => 0 },
    parent: { postMessage() {} },
    __seen: (b) => seen.push(JSON.parse(JSON.stringify(b))),
  };
  win.window = win;
  vm.createContext(win);
  vm.runInContext(script, win);
  let t = 0;
  return {
    seen,
    paint() { const cbs = rafs; rafs = []; t += 1000; cbs.forEach((cb) => cb(t)); },
    send(data) { listeners.message({ data }); },
    rafs: () => rafs.length,
  };
}

test('the snippet reads the Bit the host posts, and a Bit never pauses or plays the loop', () => {
  const f = frameWith('function draw(ctx,t,w,h){__seen(bit);}');
  f.paint();
  assert.equal(f.seen.at(-1).ready, false, 'nothing until the host sends it');
  const pic = pictureOf(X, undefined, false);
  f.send({ __xbg: 'bit', bit: pic });
  f.paint();
  const got = f.seen.at(-1);
  assert.equal(got.ready, true);
  assert.equal(got.w, pic.w);
  assert.deepEqual(got.clips.idle, pic.clips.idle);
  assert.deepEqual(got.fine, pic.fine);
  f.send({ __xbg: 'pause' });
  assert.equal(f.rafs(), 0);
  f.send({ __xbg: 'bit', bit: pic });
  assert.equal(f.rafs(), 0, 'still paused after a Bit arrives');
});

test('a malformed Bit message leaves the snippet a safe empty Bit', () => {
  const f = frameWith('function draw(ctx,t,w,h){__seen(bit);}');
  f.send({ __xbg: 'bit', bit: 'nope' });
  f.send({ __xbg: 'bit', bit: { ready: true, w: 'x', clips: 5 } });
  f.paint();
  const got = f.seen.at(-1);
  assert.equal(got.w, 0);
  assert.deepEqual(got.clips, {});
  assert.deepEqual(got.fine, { w: 0, h: 0, clips: {} });
});

test('every page has the engine the background Bit is drawn with, not only the desktop shell', async () => {
  const { readFileSync } = await import('node:fs');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const at = (src) => html.indexOf(`<script src="${src}"></script>`);
  // bg-bit.js reads it only when a frame loads, so it may come after it, in the desktop Bit's order.
  assert.ok(at('shared/src/bit-cells.js') > at('shared/src/bit.js'), 'bit-cells.js loads on every page');
  assert.ok(at('js/look/bg-bit.js') > 0);
});
