// What this PC's hardware can do, told in the first run and by Bit once (js/first-run/gear*.js).
//
// What matters: only what was found and is not used yet is offered; a try lights the real thing and a
// second tap, or a failure, puts it back as it was; what needs a page is opened after, never tried;
// the picture holds only what was found.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { Readable } from 'node:stream';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const src = (rel) => readFileSync(new URL(`../js/${rel}`, import.meta.url), 'utf8');
const PUMP = { brand: 'corsair', model: 'CORSAIR iCUE LINK LCD', shape: 'round', way: 'direct', on: false };
const LIGHTS = { count: 2, names: ['Hub', 'K70'], place: 'case', ready: true, on: false };
const plain = (v) => JSON.parse(JSON.stringify(v));

// answers: path -> what the engine says, or a function of the body.
function page(answers = {}, files = ['first-run/gear.js']) {
  const calls = [];
  const opened = [];
  const window = { t: (k) => k };
  const ctx = vm.createContext({
    window, Object, Promise, Set, Map, JSON, String, Array, setTimeout: (fn) => { setImmediate(fn); return 1; }, clearTimeout() {},
    openSettings: (page) => opened.push(page),
    fetch: async (path, opts) => {
      const body = opts?.body ? JSON.parse(opts.body) : undefined;
      calls.push([path, body]);
      const a = answers[path];
      const said = typeof a === 'function' ? a(body) : a;
      return { ok: said !== undefined && said !== null, json: async () => said };
    },
  });
  for (const f of files) vm.runInContext(src(f), ctx);
  return { window, ctx, Gear: window.XenonGear, calls, opened };
}

test('only what was found and is not used yet is offered', async () => {
  const { Gear, calls } = page({ '/api/starter/hardware': { ok: true, pump: PUMP, lights: { ...LIGHTS, on: true } } });
  const gear = await Gear.read();
  assert.deepEqual(plain(Gear.toShow(gear)), ['pump']);
  await Gear.read();
  assert.equal(calls.length, 1, 'asked once per page');
  await Gear.read(true);
  assert.equal(calls.length, 2);
  assert.deepEqual(plain(Gear.toShow(null)), []);
  assert.equal(await page({}).Gear.read(), null, 'an engine that cannot say is nothing found');
});

const LIT = { '/api/lighting/status': { enabled: false }, '/api/lighting/animation': { ok: true }, '/api/lighting/effects': { ok: true, devices: [{}] } };
const lastLights = (calls) => calls.filter((c) => c[0] === '/api/lighting/effects').at(-1)?.[1];

test('trying the lights sets the look before they turn on', async () => {
  const { Gear, calls } = page(LIT);
  await Gear.flip('lights');
  assert.deepEqual(calls.map((c) => c[0]), ['/api/lighting/status', '/api/lighting/animation', '/api/lighting/effects']);
  assert.deepEqual(calls[1][1], plain(Gear.LOOK));
  assert.deepEqual([Gear.tryOf('lights').wanted, Gear.tryOf('lights').failed], [true, false]);
});

test('the second tap leaves the engine\'s own lights exactly as they were', async () => {
  const lighting = require('../lights/lighting.js');
  const { branches } = require('../lights/routes-control.js');
  const engine = (path) => async (body) => {
    let said = null;
    await branches[`POST ${path}`](Readable.from([JSON.stringify(body)]), {}, { json: (o) => { said = o; }, err500: assert.fail }, { _persistLighting: async () => {}, _syncSessionWatch() {} });
    return said;
  };
  const kept = () => { const { enabled, lightsOut, animation, manualColor } = lighting.getConfig(); return plain({ enabled, lightsOut, animation, manualColor }); };
  for (const saved of [
    { enabled: false, animation: { style: 'breathing', color: '#ff0000', speed: 30, palette: ['#1ed760', '#0066ff'] } },
    { enabled: false, animation: { style: 'turn', palette: ['#123456'], speed: 10, reverse: true } },
    { enabled: false, lightsOut: true },
  ]) {
    lighting.applyConfig(saved);
    const had = kept();
    const { Gear } = page({ '/api/lighting/status': () => plain(lighting.getStatus()), '/api/lighting/animation': engine('/api/lighting/animation'), '/api/lighting/effects': engine('/api/lighting/effects') });
    await Gear.flip('lights');   // no lights on the test's PC: it fails, and is put back
    assert.equal(Gear.tryOf('lights').failed, true);
    assert.deepEqual(kept(), had);
  }
});

test('an engine that stops answering while the lights go off keeps the switch on, and how they were', async () => {
  let down = false;
  const had = { style: 'breathing', color: '#ff0000' };
  const { Gear, calls } = page({ ...LIT, '/api/lighting/status': { enabled: false, animation: had }, '/api/lighting/effects': () => (down ? null : { ok: true, devices: [{}] }) });
  await Gear.flip('lights');
  down = true;
  await Gear.flip('lights');
  assert.deepEqual([Gear.tryOf('lights').wanted, Gear.tryOf('lights').failed], [true, true]);
  down = false;
  await Gear.flip('lights');
  assert.equal(Gear.tryOf('lights').wanted, false);
  assert.deepEqual(lastLights(calls), { enabled: false, lightsOut: false, animation: had });
});

test('the pump is on when it really draws; one another program holds is turned off again', async () => {
  const run = (state) => page({ '/actions/run': (a) => ({ ok: true, ...(a.type === 'pumpGet' ? { direct: { state } } : {}) }) });
  const draws = run('drawing');
  await draws.Gear.flip('pump');
  assert.equal(draws.Gear.tryOf('pump').wanted, true);
  const busy = run('busy');
  await busy.Gear.flip('pump');
  assert.deepEqual([busy.Gear.tryOf('pump').wanted, busy.Gear.tryOf('pump').failed], [false, true]);
  assert.deepEqual(busy.calls.at(-1)[1], { type: 'pumpDirect', on: 'off' });
});

test('on, off and on again while the pump is still starting: it is not a failure, it ends on', async () => {
  const p = page({ '/actions/run': (a) => ({ ok: true, ...(a.type === 'pumpGet' ? { direct: { state: 'drawing' } } : {}) }) });
  const first = p.Gear.flip('pump');
  p.Gear.flip('pump');
  p.Gear.flip('pump');
  await first;
  assert.deepEqual([p.Gear.tryOf('pump').wanted, p.Gear.tryOf('pump').real, p.Gear.tryOf('pump').failed], [true, true, false]);
});

test('a part that could not be put back is not said to be off: it is tried again, or the switch stays on', async () => {
  let failing = 1;
  const direct = { on: false };
  const p = page({ '/actions/run': (a) => {
    if (a.type === 'pumpDirect' && a.on === 'off' && failing-- > 0) return null;
    if (a.type === 'pumpDirect') direct.on = a.on === 'on';
    return { ok: true, direct: { state: 'starting' } };
  } });
  const first = p.Gear.flip('pump');
  p.Gear.flip('pump');   // off while it starts, and that one "off" gets lost
  await first;
  assert.deepEqual([direct.on, p.Gear.tryOf('pump').wanted], [false, false]);
  failing = 9;
  await p.Gear.flip('pump');
  assert.deepEqual([direct.on, p.Gear.tryOf('pump').wanted, p.Gear.tryOf('pump').failed], [true, true, true]);
});

test('on again after a lost start and a lost put-back: it is really asked again, never taken for on', async () => {
  let lost = 2;
  let on = false;
  const p = page({ '/actions/run': (a) => {
    if (a.type === 'pumpDirect' && lost-- > 0) return null;
    if (a.type === 'pumpDirect') on = a.on === 'on';
    return { ok: true, direct: { state: 'drawing' } };
  } });
  const first = p.Gear.flip('pump');
  p.Gear.flip('pump');
  p.Gear.flip('pump');
  await first;
  assert.deepEqual([on, p.Gear.tryOf('pump').wanted, p.Gear.tryOf('pump').failed], [true, true, false]);
});

test('Bit\'s card after a try that could not be put back still knows how the lights were', async () => {
  let down = false;
  const had = { style: 'breathing', color: '#ff0000' };
  const { Gear, calls } = page({ ...LIT, '/api/starter/hardware': { ok: true, lights: LIGHTS }, '/api/lighting/status': { enabled: false, animation: had },
    '/api/lighting/effects': () => (down ? null : { ok: true }) });
  down = true;
  await Gear.flip('lights');
  await Gear.read(true);
  down = false;
  await Gear.flip('lights');
  assert.deepEqual(lastLights(calls), { enabled: false, lightsOut: false, animation: had });
  assert.equal(Gear.tryOf('lights').wanted, false);
});

test('each part has its page; fans only open theirs', () => {
  const { Gear, opened, calls, window } = page({ '/actions/run': { ok: true } });
  const gear = { pump: { ...PUMP, way: 'icue' }, lights: LIGHTS, fans: { count: 3, on: false } };
  assert.deepEqual(plain(Gear.pagesOf(gear, ['fans', 'lights', 'pump'])), ['pump', 'fans']);
  assert.deepEqual(plain(Gear.pagesOf({ ...gear, pump: PUMP }, ['pump'])), [], 'already on: no page');
  let wanted = '';
  window.XenonMenuScreens = { want: (id) => { wanted = id; } };
  Gear.openPage(gear, 'pump');
  assert.deepEqual([opened, wanted, calls[0][1]], [['screens'], 'setup', { type: 'pumpIcue' }]);
  Gear.openPage(gear, 'fans');
  assert.deepEqual(opened, ['screens', 'airflow']);
  assert.equal(calls.length, 1, 'nothing is asked of the fans');
});

// ── The rows ──────────────────────────────────────────────────────
function el(tag, className = '', text = '') {
  const n = {
    tag, className, textContent: text, kids: [], attrs: {}, dataset: {}, on: null,
    append(...k) { n.kids.push(...k); }, setAttribute(k, v) { n.attrs[k] = v; }, addEventListener(_e, fn) { n.on = fn; },
    classList: { toggle(c, is) { n.state = { ...n.state, [c]: is }; }, contains: (c) => n.state?.[c] === true },
  };
  return n;
}
const deep = (n) => [n, ...n.kids.flatMap(deep)];
const lineOf = (row) => deep(row).find((n) => n.className === 'fg-line').textContent;
const settle = () => new Promise((r) => { setTimeout(r, 20); });

function rows(gear, answers = {}, picks = [], from = null) {
  const p = from || page(answers, ['first-run/gear.js', 'first-run/gear-rows.js']);
  const said = [];
  const made = p.window.XenonGearRows.create(gear, { tr: (_k, words) => words, el, picks, onPick: (ids) => said.push(plain(ids)) });
  const all = (key) => deep(made.node).filter((k) => k.dataset[key]);
  const under = (id) => all('for').find((k) => k.dataset.for === id);
  const isOpen = (id) => made.node.kids.find((k) => k.kids.includes(under(id))).classList.contains('is-open');
  const chips = (id) => deep(under(id)).filter((n) => n.tag === 'input');
  return { ...p, made, said, chips, isOpen, row: (id) => all('gear').find((r) => r.dataset.gear === id), list: () => all('gear') };
}

test('a row for each thing found, off until tapped', () => {
  const r = rows({ pump: PUMP, lights: LIGHTS, fans: null });
  assert.deepEqual(r.list().map((k) => k.dataset.gear), ['pump', 'lights']);
  assert.ok(r.list().every((k) => k.attrs['aria-checked'] === 'false' && k.attrs.role === 'switch'));
  assert.equal(r.calls.length, 0, 'nothing is tried by itself');
});

test('a part with a step left says so, whatever else is picked', () => {
  const r = rows({ pump: { ...PUMP, way: 'cam' }, lights: { ...LIGHTS, ready: false }, fans: { count: 3, on: false } });
  for (const id of ['fans', 'pump', 'lights']) r.row(id).on();
  for (const id of ['fans', 'pump', 'lights']) assert.match(lineOf(r.row(id)), /^One step is left/, id);
});

test('a try that fails turns the switch back and says where to go', async () => {
  const r = rows({ pump: null, lights: LIGHTS, fans: null }, {});
  r.row('lights').on();
  assert.equal(r.row('lights').attrs['aria-checked'], 'true', 'the switch moves at the tap');
  await settle();
  assert.equal(r.row('lights').attrs['aria-checked'], 'false');
  assert.match(lineOf(r.row('lights')), /did not answer.*Lighting/);
  assert.deepEqual(plain(r.made.picks()), []);
  assert.deepEqual([r.said[0], r.said.at(-1)], [['lights'], []]);
});

test('a second tap while it runs is taken: the lights end as the switch says', async () => {
  const r = rows({ pump: null, lights: LIGHTS, fans: null }, { '/api/lighting/status': { enabled: false }, '/api/lighting/animation': { ok: true }, '/api/lighting/effects': { ok: true, devices: [{}] } });
  r.row('lights').on();
  r.row('lights').on();
  await settle();
  assert.equal(r.row('lights').attrs['aria-checked'], 'false');
  const last = r.calls.filter((c) => c[0] === '/api/lighting/effects').at(-1);
  assert.ok(!last || last[1].enabled === false);
});

test('Back while the lights are being tried: the new rows go on from there, and a tap puts the real ones back', async () => {
  const gear = { pump: null, lights: LIGHTS, fans: null };
  const old = rows(gear, LIT);
  old.row('lights').on();
  const back = rows(gear, {}, [], old);
  assert.equal(back.row('lights').attrs['aria-checked'], 'true');
  back.row('lights').on();
  await settle();
  assert.equal(back.row('lights').attrs['aria-checked'], 'false');
  assert.equal(lastLights(back.calls).enabled, false);
});

test('Back while a try is failing: the new rows say it failed', async () => {
  const gear = { pump: null, lights: LIGHTS, fans: null };
  const old = rows(gear, { ...LIT, '/api/lighting/effects': { ok: true, devices: [] } });
  old.row('lights').on();
  const back = rows(gear, {}, ['lights'], old);
  await settle();
  assert.equal(back.row('lights').attrs['aria-checked'], 'false');
  assert.match(lineOf(back.row('lights')), /did not answer/);
});

test('fans say a step is left and touch nothing; back through Back they are as they were left', async () => {
  const gear = { pump: null, lights: LIGHTS, fans: { count: 3, on: false } };
  const r = rows(gear);
  r.row('fans').on();
  await settle();
  assert.match(lineOf(r.row('fans')), /^One step is left/);
  assert.equal(r.calls.length, 0);
  assert.equal(rows(gear, {}, r.made.picks(), r).row('fans').attrs['aria-checked'], 'true');
});

test('what a part shows is picked under its switch, and only while it is on; the fans have nothing to pick', async () => {
  const r = rows({ pump: PUMP, lights: LIGHTS, fans: { count: 3, on: false } }, LIT);
  for (const id of ['pump', 'lights']) assert.deepEqual([r.isOpen(id), r.chips(id).map((c) => c.checked)], [false, [true, ...Array(r.Gear.CHOICES[id].length - 1).fill(false)]], id);
  assert.equal(r.calls.length, 0, 'drawing them asks nothing');
  r.row('lights').on();
  assert.deepEqual([r.isOpen('lights'), r.isOpen('pump')], [true, false]);
  await settle();
  r.row('lights').on();
  await settle();
  assert.equal(r.isOpen('lights'), false);
});

test('whatever a row comes to say has its room from the start, so no tap moves a switch', () => {
  const r = rows({ pump: { ...PUMP, way: 'cam' }, lights: { ...LIGHTS, ready: false }, fans: { count: 3, on: false } });
  const room = (b) => deep(b).filter((n) => String(n.className).includes('fg-room')).map((n) => n.textContent);
  const kept = r.list().map((b) => [b, room(b)]);
  for (const [b] of kept) b.on();
  for (const [b, texts] of kept) assert.ok(texts.includes(lineOf(b)), lineOf(b));
});

test('with iCUE closed the lights say to open it', () => {
  const r = rows({ pump: null, lights: { ...LIGHTS, ready: false, icue: 'closed' }, fans: null });
  assert.match(lineOf(r.row('lights')), /Open iCUE/);
});

const NO_SCREEN = { ok: true, screens: {} };

test('a face picked for the pump is kept as its own, and shown at once', async () => {
  const r = rows({ pump: PUMP, lights: null, fans: null }, { '/pump': (body) => (body ? { ok: true } : NO_SCREEN) });
  r.chips('pump')[1].on();
  await settle();
  const face = plain(r.Gear.CHOICES.pump[1].show);
  assert.deepEqual(r.calls.slice(1).map((c) => c[1]), [{ screen: 'pump', setup: 'game' }, { screen: 'pump', patch: { base: face } }, { screen: 'pump', show: face, minutes: 1 }]);
  assert.deepEqual([r.chips('pump')[1].checked, r.said.length > 0], [true, true], 'the picture is told');
});

test('turned on with nothing picked it shows the face on screen here; a pump set up before is left as it is', async () => {
  for (const [screens, saved] of [[{}, true], [{ pump: { set: true } }, false]]) {
    const { Gear, calls } = page({ '/pump': (body) => (body ? { ok: true } : { ok: true, screens }), '/actions/run': (a) => (a.type === 'pumpGet' ? { direct: { state: 'drawing' } } : { ok: true }) });
    await Gear.flip('pump');
    assert.equal(calls.some((c) => c[1]?.patch), saved);
    assert.ok(calls.findIndex((c) => c[1]?.type === 'pumpDirect') > calls.findIndex((c) => c[0] === '/pump'), 'before it starts drawing');
  }
});

test('a look picked for the lights reaches the real ones only while they are on', async () => {
  const r = rows({ pump: null, lights: LIGHTS, fans: null }, LIT);
  r.chips('lights')[1].on();
  await settle();
  assert.equal(r.calls.length, 0, 'off: only the picture changes');
  r.row('lights').on();
  await settle();
  assert.deepEqual(r.calls.find((c) => c[0] === '/api/lighting/animation')[1], plain(r.Gear.CHOICES.lights[1].show));
  r.chips('lights')[2].on();
  await settle();
  assert.deepEqual(r.calls.at(-1), ['/api/lighting/animation', plain(r.Gear.CHOICES.lights[2].show)]);
});

test('lights that cannot light yet keep the look picked, for when they are set up', async () => {
  const r = rows({ pump: null, lights: { ...LIGHTS, ready: false }, fans: null }, LIT);
  r.chips('lights')[3].on();
  await settle();
  assert.deepEqual(r.calls, [['/api/lighting/animation', plain(r.Gear.CHOICES.lights[3].show)]]);
});

test('off, on again and another look before the engine answers: how they were is not lost', async () => {
  const sent = [];
  let release;
  const held = new Promise((r) => { release = r; });
  const was = { enabled: false, animation: { style: 'none' } };
  let now = was;
  const p = page({
    '/api/lighting/status': () => now,
    '/api/lighting/animation': (body) => { now = { enabled: now.enabled, animation: body }; return { ok: true }; },
    '/api/lighting/effects': (body) => { sent.push(body); return { ok: true, devices: [{}] }; },
  });
  await p.Gear.flip('lights');
  const answer = p.ctx.fetch;
  // The answer to "as they were" is slow: the switch and a look are tapped before it comes.
  p.ctx.fetch = async (path, opts) => {
    const res = await answer(path, opts);
    if (path === '/api/lighting/effects' && JSON.parse(opts.body).animation) await held;
    return res;
  };
  const off = p.Gear.flip('lights');
  await p.Gear.flip('lights');
  const picked = p.Gear.choose('lights', 3);
  release();
  await Promise.all([off, picked]);
  await p.Gear.flip('lights');
  assert.deepEqual(sent.at(-1), { enabled: false, lightsOut: false, animation: was.animation });
});

test('a pump already set up keeps its own face, and no other is marked as on it', async () => {
  const answers = { '/pump': (body) => (body ? { ok: true } : { ok: true, screens: { lcd: { set: true } } }),
    '/actions/run': (body) => (body.type === 'pumpGet' ? { ok: true, direct: { state: 'drawing' } } : { ok: true }) };
  const r = rows({ pump: PUMP, lights: null, fans: null }, answers);
  assert.equal(r.chips('pump')[0].checked, true);
  r.row('pump').on();
  await settle();
  assert.deepEqual(r.chips('pump').map((c) => c.checked), [false, false, false]);
  r.chips('pump')[1].on();
  await settle();
  assert.deepEqual(r.chips('pump').map((c) => c.checked), [false, true, false]);
});

test('every look offered is an effect Xenon has, and every face one a pump draws', () => {
  const { Gear } = page();
  const Fx = require('../js/light-fx/light-fx.js');
  const Faces = require('../js/pump/pump-faces.js');
  const ids = Fx.LIST.map((e) => e.id);
  for (const { show } of Gear.CHOICES.lights) assert.ok(ids.includes(show.style), show.style);
  for (const { show } of Gear.CHOICES.pump) {
    const kept = Faces.normalizeFace(plain(show));
    assert.deepEqual([kept.face, kept.bg || null, kept.items || null], [show.face, show.bg || null, show.items ? plain(show.items) : null]);
  }
});

// ── After the first run ──────────────────────────────────────────
test('the first run ends with no page opened: what is left goes to Bit, on the dashboard or over the screen', () => {
  for (const [over, surface] of [[false, 'dashboard'], [true, 'any']]) {
    const { Gear, window, ctx, opened, calls } = page();
    const filed = [];
    let stopped = false;
    Object.assign(window, { BitMessages: { file: (list, _live, leaving) => { filed.push(...list); assert.equal(leaving, over); }, stop: () => { stopped = true; }, firstLine: (s) => s }, XenonHints: { once: (id, done) => done() && calls.push(['hint', id]) } });
    vm.runInContext(src('usage-ask/steps.js'), ctx);
    window.XenonGear = { ...Gear, pagesOf: () => ['pump', 'fans'] };
    window.UsageAskSteps.finishGear(['pump', 'fans'], over);
    assert.deepEqual(filed.map((m) => [m.id, m.kind, m.surface]), [['gear:next:pump.fans', 'gear', surface]]);
    assert.deepEqual([filed[0].title, filed[0].body], ['Let’s finish what you turned on', 'One step is left for each. Do it now, or whenever you like.']);
    assert.deepEqual([opened, calls], [[], [['hint', 'gear']]], 'nothing opens, and the same things are not told again');
    assert.equal(stopped, over, 'a page that is leaving shows no card');
    window.XenonGear = { ...Gear, pagesOf: () => [] };
    window.UsageAskSteps.finishGear([], over);
    assert.equal(filed.length, 1, 'nothing left: nothing to say');
  }
});

test('the card of what is left reads its parts back from its id, and nothing else', () => {
  const { Gear } = page();
  assert.deepEqual(plain(Gear.nextOf('gear:next:pump.fans')), ['pump', 'fans']);
  assert.deepEqual(plain(Gear.nextOf('gear:next:pump.disk')), ['pump']);
  assert.deepEqual(plain(Gear.nextOf('gear:found')), []);
});

test('one part left says its own step, and each way asks something else', () => {
  const { Gear } = page();
  const gear = { pump: { ...PUMP, way: 'icue' }, lights: { ...LIGHTS, ready: false }, fans: { count: 3 } };
  const fans = Gear.nextWords(gear, ['fans']);
  assert.match(fans.title, /left for the fans/);
  assert.match(fans.body, /test them first.*you start it/);
  assert.match(Gear.nextWords(gear, ['pump']).body, /iCUE/);
  assert.match(Gear.needOf({ pump: { ...PUMP, way: 'cam' } }, 'pump'), /NZXT CAM/);
  assert.match(Gear.needOf(gear, 'lights'), /plugged/);
});

// ── The picture ───────────────────────────────────────────────────
test('the picture holds only the pump and the fans that were found, and the screen sits on the pump', () => {
  const p = page({}, ['light-fx/pump-art.js', 'first-run/gear-case.js']);
  const count = (gear) => {
    const { parts, screen } = p.window.XenonGearCase.partsOf(gear);
    return { pump: parts.filter((x) => x.of === 'pump').length, fans: parts.filter((x) => x.of === 'fans').length, screen: !!screen };
  };
  assert.deepEqual(count({ pump: null, lights: LIGHTS, fans: null }), { pump: 0, fans: 0, screen: false });
  assert.deepEqual(count({ pump: PUMP, lights: null, fans: { count: 7 } }), { pump: 1, fans: 3, screen: true });
  assert.deepEqual(count({ pump: null, lights: null, fans: { count: 1 } }), { pump: 0, fans: 1, screen: false });
  for (const [pump, head] of [[PUMP, 'corsairLink'], [{ brand: 'nzxt', shape: 'round' }, 'krakenElite'], [{ brand: 'nzxt', shape: 'square' }, 'krakenPlus']]) {
    assert.equal(p.window.XenonGearCase.headOf(pump), head);
    const { parts, screen } = p.window.XenonGearCase.partsOf({ pump, lights: null, fans: { count: 3 } });
    const cap = parts.find((x) => x.of === 'pump').spec;
    const fan = parts.find((x) => x.of === 'fans').spec;
    assert.ok(cap.half < fan.r * 0.9, 'a pump is smaller than a fan, as the real one');
    assert.ok(screen.px >= 240, 'its page is drawn at the screen\'s own pixels');
    assert.deepEqual([screen.x, screen.y], [cap.x, cap.y]);
  }
});

// ── Bit's card ────────────────────────────────────────────────────
function offer({ gear, seen = [], asking = false, browserAsks = false }) {
  const filed = [];
  let kind = null;
  const marked = [];
  let ready = null;
  const window = {
    t: (k) => k,
    XenonGear: { PARTS: ['pump', 'lights', 'fans'], read: async () => gear, toShow: (g) => ['pump', 'lights', 'fans'].filter((id) => g[id] && !g[id].on),
      nextOf: (id) => (id.startsWith('gear:next:') ? id.slice(10).split('.') : []) },
    BitMessages: { kind: (_k, how) => { kind = how; }, firstLine: (s) => s, file: async (list) => { filed.push(...list); return true; } },
    XenonHints: { seen: async () => seen, once: async (id, show) => { marked.push(id); await show(); } },
    XenonStartupCards: { whenReady: (fn) => { ready = fn; } },
    UsageAsk: { shouldAsk: () => asking },
    SurfacePicker: { shouldAsk: () => browserAsks },
  };
  const ctx = vm.createContext({ window, Object, Promise, Intl, lang: 'en', document: { readyState: 'complete', querySelector: () => null }, addEventListener() {} });
  vm.runInContext(src('first-run/gear-offer.js'), ctx);
  return { go: () => ready(), filed, marked, again: (id) => kind.again({ id }) };
}

test('Bit tells it once: not during a first run, not twice, not when there is nothing left to show', async () => {
  const gear = { pump: PUMP, lights: null, fans: null };
  const due = offer({ gear });
  await due.go();
  assert.deepEqual([due.filed.map((m) => [m.id, m.kind, m.surface]), due.marked], [[['gear:found', 'gear', 'dashboard']], ['gear']].map(plain));
  for (const not of [{ gear, asking: true }, { gear, browserAsks: true }, { gear, seen: ['gear'] }, { gear: { pump: { ...PUMP, on: true }, lights: null, fans: null } }, { gear: null }]) {
    const o = offer(not);
    await o.go();
    assert.deepEqual([o.filed, o.marked], [[], []], 'and a PC with nothing is not marked, so a pump bought later is still told about');
  }
});

test('it names what it found, and the chat keeps it only while there is something to do', async () => {
  const two = offer({ gear: { pump: PUMP, lights: null, fans: { count: 3, on: false } } });
  await two.go();
  assert.match(two.filed[0].body, /found a screen on your pump and fans\./);
  assert.deepEqual([await two.again('gear:found'), await two.again('gear:next:fans'), await two.again('gear:next:lights')], [true, true, false]);
  const used = offer({ gear: { pump: { ...PUMP, on: true }, lights: null, fans: null } });
  assert.equal(await used.again('gear:found'), false);
});

test('a key for each part left: it opens that page, and the others are kept for another day', async () => {
  for (const [surface, over] of [['dashboard', false], ['screen', true]]) {
    const did = [];
    let kind = null;
    const found = { pump: PUMP, lights: null, fans: { count: 3, on: false } };
    const window = {
      t: (k) => k,
      XenonGear: { PARTS: ['pump', 'lights', 'fans'], read: async () => found, toShow: (g) => ['pump', 'lights', 'fans'].filter((id) => g[id] && !g[id].on),
        nextOf: () => ['pump', 'lights', 'fans'], fileNext: (_g, ids, at) => did.push(['left', ids, at]), needOf: (_g, id) => `what ${id} needs`, nextWords: (_g, ids) => ({ title: `title ${ids}`, body: 'words' }), openPage: (_g, id, at) => did.push(['open', id, at]) },
      BitMessages: { surface, kind: (_k, how) => { kind = how; }, firstLine: (s) => s, file: async () => true },
      XenonHints: { seen: async () => ['gear'] },
    };
    vm.runInContext(src('first-run/gear-offer.js'), vm.createContext({ window, Object, Promise, makeEl: el, document: { readyState: 'complete', querySelector: () => null }, addEventListener() {} }));
    let box = null;
    const title = { textContent: 'before' };
    const card = { setAttribute() {}, querySelector: () => title };
    kind.extra({ isConnected: true, parentElement: card, replaceChildren() {}, after: (n) => { box = n; } }, null, () => did.push(['close']), { id: 'gear:next:pump.lights.fans' });
    await settle();
    assert.deepEqual(box.kids.map((k) => k.textContent), ['Set up the pump', 'Set up the fans'], 'lights are gone meanwhile');
    assert.equal(title.textContent, 'title pump,fans', 'the card says what is left now');
    assert.deepEqual(box.kids.map((k) => k.kids[0].textContent), ['what pump needs', 'what fans needs']);
    box.kids[1].on();
    assert.deepEqual(plain(did), [['close'], ['left', ['pump'], over], ['open', 'fans', over]]);
  }
});
