import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const bit = require('../src/bit.js');
const ACTS = ['head', 'body', 'hand'].flatMap((part) => require(`../src/bit-acts-${part}.js`).CLIPS);
const D = require('../src/bit-director.js');
const looks = require('../src/bit-look.js');
const genome = require('../src/bit-genome.js');
const wardrobe = require('../src/bit-wardrobe.js');

const DESK_FRAMES = 24; // js/bit-companion/desk-frames.js MAX_FRAMES: a longer clip never plays on the desktop

const named = (e) => (Array.isArray(e) ? e : [e]);
const wearing = (...ids) => looks.lookOf(genome.decode('0123456789abcdef'), { worn: wardrobe.outfit(ids) });
const rects = (id, i, look) => bit.renderFrame(id, i, { look }).layers.flatMap((l) => l.rects);
const has = (list, id) => {
  const [{ fill, cells: [[x, y]] }] = wardrobe.item(id).layers;
  return list.some((r) => r.fill === fill && r.x === x && r.y === y);
};

test('every item does something of its own: a new one comes with its act', () => {
  for (const it of wardrobe.ITEMS) {
    if (it.slot === 'move') continue; // a way to teleport is an act already
    assert.ok(D.actOf(it.id), `${it.id} has no act, so nobody has a reason to get it: draw one (bit-acts-kit.js)`);
  }
});

test('every frame of an act is a frame', () => {
  for (const c of ACTS) c.frames.forEach((f, i) => assert.ok(f.ms >= 60, `${c.id}[${i}] has no time of its own`));
});

test('the hub\'s items too, before they are given', () => {
  for (const id of ['crown', 'cape', 'wings', 'sled', 'skateboard', 'lantern']) assert.ok(D.actOf(id), `${id} has no act`);
});

test('no two items share an act', () => {
  const seen = new Map();
  for (const c of ACTS) {
    const key = JSON.stringify(c.frames);
    assert.ok(!seen.has(key), `${c.id} is ${seen.get(key)}`);
    seen.set(key, c.id);
  }
});

test('an act plays everywhere: short enough for the desktop, every part drawn, nothing off the sides', () => {
  const { x: left, w } = bit.STAGE;
  for (const c of ACTS) {
    assert.equal(bit.clip(c.id), c, `${c.id} reached the engine`);
    assert.ok(c.frames.length <= DESK_FRAMES, `${c.id}: ${c.frames.length} frames`);
    c.frames.forEach((f, i) => {
      assert.ok((f.dy || 0) >= -2, `${c.id}[${i}] jumps too high for a hat`);
      for (const e of f.ex || []) {
        const [name, dx = 0] = named(e);
        const part = bit.parts[name];
        assert.ok(part, `${c.id}[${i}]: unknown part ${name}`);
        const move = dx + (part.attach ? f.dx || 0 : 0);
        for (const [cx, , cw = 1] of (part.layers || [part]).flatMap((l) => l.cells)) {
          assert.ok(cx + move >= left && cx + cw + move <= left + w, `${c.id}[${i}]: ${name} is cut by the side`);
        }
      }
    });
  }
});

test('only a Bit that wears the item plays its act', () => {
  const played = (worn, more) => {
    const ids = new Set();
    for (let k = 0; k < 400; k++) ids.add(D.pickFidget({ hour: 14, worn, ...more }, [], () => (k + 0.5) / 400));
    return ACTS.filter((c) => ids.has(c.id)).map((c) => c.id);
  };
  assert.deepEqual(played(undefined), []);
  assert.deepEqual(played(['sunHat']), []);
  assert.deepEqual(played(['balloon']), ['actBalloon']);
  assert.deepEqual(played(['rainBoots']), ['actRainBoots']);
  assert.deepEqual(played(['rainBoots'], { weather: 'rain' }), ['actRainBoots', 'actRainBootsRain']);
});

test('the act comes back often enough to be seen, and leaves room for the rest', () => {
  const count = 2000;
  let n = 0;
  for (let k = 0; k < count; k++) n += D.pickFidget({ hour: 14, worn: ['topHat'] }, [], () => (k + 0.5) / count) === 'actTopHat';
  assert.ok(n / count > 0.1 && n / count < 0.3, `${n} of ${count}`);
});

test('with a lot on, its acts all come up, and the rest still does', () => {
  const worn = ['topHat', 'glasses', 'scarf', 'backpack', 'boots', 'balloon', 'hut'];
  const seen = new Set();
  let n = 0;
  for (let k = 0; k < 4000; k++) {
    const id = D.pickFidget({ hour: 14, worn }, [], () => (k + 0.5) / 4000);
    if (ACTS.some((c) => c.id === id)) { n += 1; seen.add(id); }
  }
  assert.equal(seen.size, worn.length);
  assert.ok(n / 4000 < 0.4, `${n} of 4000`);
});

test('a game starting: a Bit with a gamepad plays with its own', () => {
  const start = (worn) => D.createDirector({ temperament: 'calm' }).react('gameStart', { hour: 14, worn });
  assert.equal(start(['gamepad']), 'actGamepad');
  assert.equal(start(['balloon']), 'padReady');
  assert.equal(start(undefined), 'padReady');
});

test('an item is set down only in the frames that draw it another way', () => {
  const look = wearing('topHat', 'sneakers');
  const { frames } = bit.clip('actTopHat');
  const off = frames.findIndex((f) => f.takes?.includes('topHat'));
  assert.ok(off > 0);
  const raised = look.worn.find((w) => w.id === 'topHat').raise;
  const light = (i, up) => look.tip.light.every(([x, y]) => rects('actTopHat', i, look).some((r) => r.x === x && r.y === y - up));
  assert.ok(raised > 0 && light(0, raised), 'at first the antenna stands on the hat it wears');
  assert.ok(light(off, 0), 'with the hat drawn in front, the antenna is back in its place under it');
  for (const i of [0, off]) assert.ok(has(rects('actTopHat', i, look), 'sneakers'), 'the rest stays on');
  assert.deepEqual([...look.ids].sort(), ['sneakers', 'topHat']);
});

test('a ride set down leaves Bit on the floor', () => {
  const cells = [[-1, 9, 14, 2]];
  const sled = { id: 'testSled', slot: 'ride', source: 'shop', price: 200, layers: [{ fill: '#b9783f', cells }] };
  const look = looks.lookOf(genome.decode('0123456789abcdef'), { worn: [sled] });
  const body = (id) => bit.renderFrame(id, 0, { look }).layers.find((l) => l.clipFloor && l.rects.some((r) => r.fill === look.body)).transform;
  assert.equal(body('idle').dy, -2);
  assert.equal(body('actRainBoots'), null);
});
