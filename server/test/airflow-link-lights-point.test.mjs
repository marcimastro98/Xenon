// "Spin it up" on a fan of an iCUE LINK hub also lights it: white, the rest of the hub dark,
// whatever the lights paint meanwhile, and back to what they asked when the spin ends. Asked
// by a beta tester with a chain of quiet fans that sound alike (Discord, Dec 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { layoutOf } = require('../airflow/corsair-link-lights.js');
const { createLinkLights } = require('../airflow/link-lights.js');
const { createAirflowActions } = require('../airflow/actions.js');

const RED = { r: 255, g: 0, b: 0 };
// The measured chain: a screen on 1, a TITAN pump on 2, three RX RGB fans on 13-15.
const CHAIN = [
  { channel: 1, type: 0x06, model: 0 }, { channel: 2, type: 0x11, model: 5 },
  { channel: 13, type: 0x0f, model: 0 }, { channel: 14, type: 0x0f, model: 0 }, { channel: 15, type: 0x0f, model: 0 },
];
const LAYOUT = layoutOf(CHAIN);
const fanSlots = (n) => LAYOUT.segments.filter((s) => s.kind === 'fan').at(n - 13).ledIds.map((id) => LAYOUT.slotOf.get(id));

// A session that takes every frame at once.
function session() {
  const s = { painted: [], coloursOpen: () => true, paint: async (data) => { s.painted.push(data); } };
  return s;
}
const settle = () => new Promise((r) => setImmediate(r));
// Each slot's colour in a painted frame.
const slots = (data) => Array.from({ length: data.length / 3 }, (_, i) => data.slice(i * 3, i * 3 + 3).join(','));

function held() {
  const lights = createLinkLights();
  const s = session();
  lights.attach(s, CHAIN);
  const [dev] = lights.devices();
  return { lights, s, dev, paint: (c) => lights.write(dev, dev.ledIds.map(() => c)) };
}

test('the fan pointed out lights white, the rest of the hub dark; the lights come back when it ends', async () => {
  const { lights, s, paint } = held();
  paint(RED);
  await settle();
  lights.point('link:hub:ch-14');
  await settle();
  const on = slots(s.painted.at(-1));
  const mine = new Set(fanSlots(14));
  on.forEach((c, i) => assert.equal(c, mine.has(i) ? '255,255,255' : '0,0,0', `slot ${i}`));
  lights.point('link:hub:ch-14');
  await settle();
  assert.equal(s.painted.length, 2, 'the same fan again: nothing new to paint');
  lights.point(null);
  await settle();
  const lit = new Set(LAYOUT.slotOf.values());
  slots(s.painted.at(-1)).forEach((c, i) => assert.equal(c, lit.has(i) ? '255,0,0' : '0,0,0', `slot ${i}: the lights' red again`));
});

test('frames the lights send while a fan is pointed out keep it alone and white', async () => {
  const { lights, s, paint } = held();
  lights.point('link:hub:ch-13');
  paint(RED);
  await settle();
  const mine = new Set(fanSlots(13));
  slots(s.painted.at(-1)).forEach((c, i) => assert.equal(c, mine.has(i) ? '255,255,255' : '0,0,0', `slot ${i}`));
});

test('with no lights painted yet, the pointed fan lights alone, then the hub goes dark again', async () => {
  const { lights, s } = held();
  lights.point('link:hub:ch-15');
  await settle();
  assert.equal(slots(s.painted[0]).filter((c) => c === '255,255,255').length, 8);
  lights.point(null);
  await settle();
  assert.ok(slots(s.painted[1]).every((c) => c === '0,0,0'));
});

test('only a fan of the held hub with lights lights up; nothing is painted for any other', async () => {
  const lights = createLinkLights();
  assert.equal(lights.lit('link:hub:ch-13'), false, 'not held');
  lights.point('link:hub:ch-13');
  const s = session();
  lights.attach(s, CHAIN);
  assert.equal(lights.lit('link:hub:ch-13'), true);
  assert.equal(lights.lit('link:hub:ch-7'), false, 'nothing on that channel');
  assert.equal(lights.lit('lhm:lpc-nct6687dr-0:control-10'), false, 'a motherboard header');
  lights.point('lhm:lpc-nct6687dr-0:control-10');
  await settle();
  assert.equal(slots(s.painted[0]).filter((c) => c === '255,255,255').length, 8, 'pointed before the hub was held: lit once it is');
  assert.ok(slots(s.painted.at(-1)).every((c) => c === '0,0,0'), 'a board fan is no hub fan: the pointed one ended');
  const unknown = createLinkLights();
  unknown.attach(session(), [...CHAIN, { channel: 3, type: 0x01, model: 0 }]);
  assert.equal(unknown.lit('link:hub:ch-13'), false, 'a chain without a layout shows no lights');
});

test('the menu and Bit are told whether the fan pointed out lights up', async () => {
  const fans = [{ id: 'link:hub:ch-13', kind: 'fan' }, { id: 'lhm:lpc-nct6687dr-0:control-10', kind: 'fan' }];
  const loop = {
    status: () => ({ at: Date.now(), fans }),
    identify: { state: () => 'ready', start: () => ({ ok: true, seconds: 20 }), stop() {} },
  };
  const store = { ready: async () => ({ fans: {}, options: {}, slider: 25 }) };
  const actions = createAirflowActions({ store, loop, fanLit: (id) => id.startsWith('link:') });
  const v = await actions.view();
  assert.deepEqual(v.fans.map((f) => f.lit), [true, false]);
  assert.deepEqual(await actions.run({ type: 'airflowIdentify', fan: 'link:hub:ch-13', do: 'start' }), { ok: true, seconds: 20, lit: true });
});

test('once the lights let go (off), a spin that ends leaves the hub dark, not their old colours', async () => {
  const { lights, s, paint } = held();
  paint(RED);
  await settle();
  await lights.off();
  lights.point('link:hub:ch-13');
  await settle();
  lights.point(null);
  await settle();
  assert.ok(slots(s.painted.at(-1)).every((c) => c === '0,0,0'));
  // Off during a spin too.
  paint(RED);
  lights.point('link:hub:ch-14');
  await settle();
  await lights.off();
  lights.point(null);
  await settle();
  assert.ok(slots(s.painted.at(-1)).every((c) => c === '0,0,0'));
});

test('a new session in the middle of a spin lights the fan at once, with nothing else asked', async () => {
  const { lights } = held();
  lights.point('link:hub:ch-15');
  await settle();
  const fresh = session();
  lights.attach(fresh, CHAIN);
  await settle();
  assert.equal(slots(fresh.painted[0]).filter((c) => c === '255,255,255').length, 8);
});
