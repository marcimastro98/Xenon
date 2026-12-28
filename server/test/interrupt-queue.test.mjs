// Interrupt arbiter (js/alerts/interrupt-queue.js) — the shared busy() test, the
// priority-ordered single poller and the cross-channel daily budget that keep
// modals from stacking on top of each other.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const IQ = require('../js/alerts/interrupt-queue.js');

// ── Minimal stubs: enough surface for busy(), nothing more ──────────────────
function makeStorage(seed) {
  const map = new Map(Object.entries(seed || {}));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    _map: map,
  };
}

// `classes` = body classList contents, `overlays` = selectors currently present.
function makeDoc(state) {
  const s = state;
  return {
    body: { classList: { contains: (c) => s.classes.includes(c) } },
    querySelector: (sel) => {
      const wanted = sel.split(',').map((x) => x.trim());
      return s.overlays.some((o) => wanted.includes(o)) ? {} : null;
    },
  };
}

function harness(opts) {
  const o = opts || {};
  const state = { classes: o.classes || [], overlays: o.overlays || [] };
  const storage = makeStorage(o.seed);
  const iq = IQ.create({
    doc: makeDoc(state),
    storage,
    // Timers are inert: tests drive the poller through _tick() so ordering is
    // deterministic and no test depends on wall-clock time.
    setInterval: () => 1,
    clearInterval: () => {},
  });
  return { iq, state, storage };
}

// ── busy() ─────────────────────────────────────────────────────────────────
test('busy() is false on a clear dashboard and true for any immersive mode', () => {
  const { iq, state } = harness();
  assert.equal(iq.busy(), false);
  for (const cls of ['game-mode', 'lock-screen-active', 'ambient-scene-open', 'ambient-canvas-open', 'ambient-idle']) {
    state.classes = [cls];
    assert.equal(iq.busy(), true, cls + ' must block an interruption');
  }
});

test('busy() covers the SDK security dialogs the old selector list missed', () => {
  const { iq, state } = harness();
  // A promo modal over a grant/clipboard/open-external prompt is the one stacking
  // order that must never happen: the user is being asked to approve something.
  for (const sel of ['.cw-perm-backdrop', '.cw-clip-backdrop', '.cw-ext-backdrop']) {
    state.overlays = [sel];
    assert.equal(iq.busy(), true, sel + ' must block an interruption');
  }
});

test('busy() covers the two first-run surfaces, which nothing may cover', () => {
  // The screen question is a QUESTION. A promo modal drawn over it leaves a new
  // user unable to answer the one thing the app asked them, and at z-index 4000
  // against the picker's 4100 it can land behind the dialog as well. Measured on
  // a real first run before these two selectors were here: the catalog drop
  // fires ~20s after load and the hub message ~35s, and both found the screen
  // idle while "Dove vuoi Xenon?" was on it.
  const { iq, state } = harness();
  for (const sel of ['.sp-overlay']) {
    state.overlays = [sel];
    assert.equal(iq.busy(), true, sel + ' must block an interruption');
  }
});

test('the priority ladder puts What\'s New above every promo channel', () => {
  // Reading a promo before being told what changed in the version you are
  // already running is the wrong order, and it is the order that happens when
  // both are waiting for the same gap.
  const P = IQ.PRIORITY;
  assert.ok(P.update > P.limited, 'update must outrank a limited drop');
  assert.ok(P.limited > P.drop && P.drop > P.message && P.message > P.tip);
});

test('registerOverlay extends the busy set and ignores junk', () => {
  const { iq, state } = harness();
  state.overlays = ['.my-overlay'];
  assert.equal(iq.busy(), false);
  iq.registerOverlay('.my-overlay');
  assert.equal(iq.busy(), true);
  iq.registerOverlay('');            // no-op, must not widen the selector
  iq.registerOverlay(null);
  assert.equal(iq.busy(), true);
});

// ── whenIdle() ─────────────────────────────────────────────────────────────
test('whenIdle runs immediately when nothing is on screen', () => {
  const { iq } = harness();
  let ran = false;
  iq.whenIdle(() => { ran = true; });
  assert.equal(ran, true);
  assert.equal(iq._waiting(), 0);
});

test('whenIdle waits while busy, then fires on the first idle tick', () => {
  const { iq, state } = harness({ overlays: ['.upd-overlay'] });
  let ran = false;
  iq.whenIdle(() => { ran = true; });
  assert.equal(ran, false);
  iq._tick();
  assert.equal(ran, false, 'still behind What\'s New');
  state.overlays = [];              // update modal dismissed
  iq._tick();
  assert.equal(ran, true);
});

test('the highest priority waiter wins the gap, and only one runs per tick', () => {
  const { iq, state } = harness({ overlays: ['.upd-overlay'] });
  const order = [];
  iq.whenIdle(() => order.push('tip'), { priority: IQ.PRIORITY.tip });
  iq.whenIdle(() => order.push('limited'), { priority: IQ.PRIORITY.limited });
  iq.whenIdle(() => order.push('drop'), { priority: IQ.PRIORITY.drop });

  state.overlays = [];
  iq._tick();
  assert.deepEqual(order, ['limited'], 'scarcity outranks the rest');
  assert.equal(iq._waiting(), 2, 'the others stay queued, they are not dropped');

  // Presenting made the screen busy again; nothing else may slip through.
  state.overlays = ['.cgal-overlay'];
  iq._tick();
  assert.deepEqual(order, ['limited']);

  state.overlays = [];
  iq._tick(); iq._tick();
  assert.deepEqual(order, ['limited', 'drop', 'tip']);
});

test('equal priorities keep insertion order so nobody is starved', () => {
  const { iq, state } = harness({ overlays: ['.cgal-overlay'] });
  const order = [];
  iq.whenIdle(() => order.push('first'), { priority: IQ.PRIORITY.message });
  iq.whenIdle(() => order.push('second'), { priority: IQ.PRIORITY.message });
  state.overlays = [];
  iq._tick(); iq._tick();
  assert.deepEqual(order, ['first', 'second']);
});

test('a waiter gives up after maxTries instead of polling forever', () => {
  const { iq } = harness({ overlays: ['.upd-overlay'] });
  let ran = false;
  iq.whenIdle(() => { ran = true; }, { maxTries: 3 });
  for (let i = 0; i < 5; i++) iq._tick();
  assert.equal(iq._waiting(), 0);
  assert.equal(ran, false, 'it expired rather than firing late');
});

test('a waiter with no limit outlasts a long game and fires when it ends', () => {
  const { iq, state } = harness({ classes: ['game-mode'] });
  let ran = false;
  iq.whenIdle(() => { ran = true; }, { maxTries: Infinity });
  for (let i = 0; i < 1000; i++) iq._tick();
  assert.equal(iq._waiting(), 1, 'an hour of game does not lose it');
  assert.equal(ran, false);
  state.classes = [];
  iq._tick();
  assert.equal(ran, true);
});

test('a waiter with no stated limit still gives up', () => {
  const { iq } = harness({ overlays: ['.upd-overlay'] });
  iq.whenIdle(() => {});
  for (let i = 0; i < 201; i++) iq._tick();
  assert.equal(iq._waiting(), 0);
});

test('cancel removes a queued waiter', () => {
  const { iq, state } = harness({ overlays: ['.upd-overlay'] });
  let ran = false;
  const cancel = iq.whenIdle(() => { ran = true; });
  cancel();
  state.overlays = [];
  iq._tick();
  assert.equal(ran, false);
  assert.equal(iq._waiting(), 0);
});

test('a throwing channel does not stall the queue', () => {
  const { iq, state } = harness({ overlays: ['.upd-overlay'] });
  const order = [];
  iq.whenIdle(() => { throw new Error('boom'); }, { priority: IQ.PRIORITY.limited });
  iq.whenIdle(() => order.push('survivor'), { priority: IQ.PRIORITY.drop });
  state.overlays = [];
  iq._tick(); iq._tick();
  assert.deepEqual(order, ['survivor']);
});

// ── What this device was already told ──────────────────────────────────────
test('the seen list reads the key catalog-drop.js wrote, for the inbox to import once', () => {
  const { iq } = harness({ seed: { [IQ.K_SEEN]: JSON.stringify(['legacy-entry']) } });
  assert.deepEqual(iq.readSeen(), ['legacy-entry']);
});

test('corrupt stored state degrades to empty instead of throwing', () => {
  const { iq } = harness({ seed: { [IQ.K_SEEN]: '{not json' } });
  assert.deepEqual(iq.readSeen(), []);
});

test('a waiter for a screen nobody touches runs there, past one that waits for a person', () => {
  const { iq, state } = harness({ classes: ['ambient-idle'] });
  const order = [];
  iq.whenIdle(() => order.push('offer'), { priority: IQ.PRIORITY.drop });
  iq.whenIdle(() => order.push('seen'), { priority: IQ.PRIORITY.tip, away: true });
  iq._tick();
  assert.deepEqual(order, ['seen']);
  state.classes = [];
  iq._tick();
  assert.deepEqual(order, ['seen', 'offer']);
  state.classes = ['ambient-idle'];
  iq.whenIdle(() => order.push('at once'), { away: true });
  assert.equal(order.at(-1), 'at once');
});

test('what waits to be seen may show on a screen nobody touches, and nowhere else busy', () => {
  const { iq, state } = harness();
  state.classes = ['ambient-idle'];
  assert.equal(iq.busy({ away: true }), false);
  assert.equal(iq.busy({ away: false }), true);
  assert.equal(iq.busy({}), true);
  for (const cls of ['game-mode', 'lock-screen-active', 'ambient-scene-open', 'ambient-canvas-open']) {
    state.classes = ['ambient-idle', cls];
    assert.equal(iq.busy({ away: true }), true, cls);
  }
  state.classes = [];
  state.overlays = ['.cw-perm-backdrop'];
  assert.equal(iq.busy({ away: true }), true, 'a dialog is still a dialog');
});
