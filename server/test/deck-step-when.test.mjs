// The steps of a key that run only while something is on or off: how they are stored, chosen at a press,
// run from the server, and agreed to.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const DA = require('../js/deck/deck-actions.js');
const T = require('../js/deck/trigger-steps.js');
const M = require('../js/deck/deck-model.js');
const { createStateNow } = require('../deck/state-now.js');
const { createDeckShortcutRunner } = require('../deck/deck-shortcut-runner.js');
const { fingerprint, describeSteps } = require('../deck/deck-press.js');

const open = (path) => ({ type: 'openUrl', url: 'https://x.test/' + path });
const LIVE = { source: 'obsStreaming' };
const OFF_AIR = { source: 'obsStreaming', not: true };

test('a condition is kept on its step, and a step whose condition is not known here never runs', () => {
  const steps = DA.triggerSteps({ steps: [{ action: open('a'), when: OFF_AIR }, { action: open('b'), when: { source: 'nope' } }, { action: open('c'), when: { source: 'micMuted', not: 'yes' } }] });
  assert.deepEqual(steps.map((s) => [s.action.url.split('/').pop(), s.when]), [['a', OFF_AIR], ['c', { source: 'micMuted' }]]);
  assert.equal(T.cleanWhen({ source: 'constructor' }), null);
});

test('one step with a condition stays a step, one without is the bare action', () => {
  assert.deepEqual(DA.compactTrigger([{ action: open('a') }]), DA.validateAction(open('a')));
  const kept = DA.compactTrigger([{ action: open('a'), when: LIVE }]);
  assert.deepEqual(DA.triggerSteps(kept).map((s) => s.when), [LIVE]);
  assert.deepEqual(DA.triggerSteps(kept), DA.triggerSteps(DA.compactTrigger(DA.triggerSteps(kept))), 'the same after another save');
});

test('go live or stop: one press runs only the half that was true at the press', () => {
  const steps = [{ action: open('start'), when: OFF_AIR }, { action: open('stop'), when: LIVE }, { action: open('always') }];
  const urls = (on) => T.stepsNow(steps, { obsStreaming: on }).map((s) => s.action.url.split('/').pop());
  assert.deepEqual(urls(false), ['start', 'always']);
  assert.deepEqual(urls(true), ['stop', 'always']);
  assert.deepEqual(T.whenSources(steps), ['obsStreaming']);
  assert.equal(T.stepsNow(steps, { obsStreaming: null }), null, 'none of it runs when it cannot be told');
  assert.equal(T.stepsNow(steps, {}), null);
});

test('every state a step can wait on is one the page can tell', () => {
  for (const source of T.WHEN_SOURCES) {
    assert.ok(M.DECK_STATE_SOURCES.includes(source), source);
    const on = source === 'timerRunning' ? { timers: { tea: { status: 'running' } } } : { [source]: true };
    assert.equal(M.evaluateKeyState({ source }, on), true, source);
    assert.equal(M.evaluateKeyState({ source }, {}), false, source);
  }
});

test('the server tells a state it cannot read from one that is off', async () => {
  const now = createStateNow({ micMuted: () => true, obsStreaming: async () => { throw new Error('closed'); }, replayOn: async () => false, mediaPlaying: () => undefined });
  assert.deepEqual(await now(['micMuted', 'obsStreaming', 'replayOn', 'mediaPlaying', 'timerRunning', 'micMuted']), { micMuted: true, obsStreaming: null, replayOn: false, mediaPlaying: null, timerRunning: null });
});

function runner(states, tap) {
  const ran = [];
  const told = [];
  const key = { id: 'k1', kind: 'action', title: 'Live', icon: { type: 'emoji', value: 'x' }, triggers: { tap } };
  const r = createDeckShortcutRunner({
    readConfigs: async () => ({ deck: M.normalizeDeckConfig({ cols: 1, rows: 1, activeProfile: 'p', profiles: [{ id: 'p', name: 'P', root: { pages: [{ keys: [key] }] } }] }) }),
    stateNow: createStateNow(states),
    run: async (action) => { ran.push(action.url.split('/').pop()); return { ok: true }; },
    broadcast: (event, data) => told.push([event, data.error]),
  });
  return { r, ran, told };
}
const LIVE_KEY = { steps: [{ action: open('start'), when: OFF_AIR }, { action: open('stop'), when: LIVE }] };

test('a key run by the server follows its conditions, read once', async () => {
  let live = false;
  const { r, ran } = runner({ obsStreaming: () => { const was = live; live = true; return was; } }, LIVE_KEY);
  assert.deepEqual(await r.pressKey('k1', () => null), { ok: true });
  assert.deepEqual(ran, ['start']);
  assert.deepEqual(await r.pressKey('k1', () => null), { ok: true });
  assert.deepEqual(ran, ['start', 'stop']);
});

test('a condition that cannot be read runs nothing and says so', async () => {
  const { r, ran, told } = runner({ obsStreaming: () => null }, LIVE_KEY);
  assert.deepEqual(await r.pressKey('k1', () => null), { ok: false, error: 'state_unknown' });
  assert.deepEqual(ran, []);
  assert.deepEqual(told, [['deck_shortcut_failed', 'state_unknown']]);
});

test('a condition is part of what a person agreed to, and a key without one keeps its print', () => {
  const plain = [{ action: DA.validateAction(open('a')), delayMs: 0 }];
  const held = [{ ...plain[0], when: LIVE }];
  assert.notEqual(fingerprint(plain), fingerprint(held));
  assert.notEqual(fingerprint(held), fingerprint([{ ...plain[0], when: OFF_AIR }]));
  assert.equal(describeSteps(held)[0].when, 'deck_when_obsStreaming');
  assert.equal(describeSteps([{ ...plain[0], when: OFF_AIR }])[0].when, 'deck_when_not_obsStreaming');
  assert.equal('when' in describeSteps(plain)[0], false);
});

test('a dashboard asks this PC for what a key waits on, and only for that', async () => {
  const { routes } = require('../deck/routes-states.js');
  const ask = async (of) => {
    let sent = null;
    await routes['GET /deck/states-now'](null, null, { json: (body) => { sent = body; }, urlObj: new URL('http://x.test/deck/states-now?of=' + of) },
      { deckShortcutRunner: { stateNow: createStateNow({ micMuted: () => true }) } });
    return sent.states;
  };
  assert.deepEqual(await ask('micMuted,obsStreaming'), { micMuted: true, obsStreaming: null });
  assert.deepEqual(await ask('__proto__,nope,'), {});
});

test('the replay is on when it is recording, as the keys show it, not when it waits for a game', async () => {
  const { createDeckStates } = require('../deck/state-readers.js');
  const states = (status) => createDeckStates({ isGameRunning: () => false, getMediaInfo: async () => null, recorder: () => null, replay: () => ({ status: () => status }) });
  assert.deepEqual(await states({ enabled: true, on: false, waiting: true })(['replayOn']), { replayOn: false });
  assert.deepEqual(await states({ enabled: true, on: true })(['replayOn']), { replayOn: true });
});

test('a tap goes by what the PC answers, and runs nothing when it does not', async () => {
  const held = async (answer) => {
    const asked = [];
    const window = { DeckTriggerSteps: T, DeckStoreReads: {} };
    vm.runInNewContext(readFileSync(new URL('../js/deck/live-state.js', import.meta.url), 'utf8'), {
      window, AbortSignal, console: { warn() {} }, fetch: async (url) => { asked.push(url); return answer(); },
    });
    const run = async (steps) => (await window.DeckLiveState.heldSteps(steps))?.map((s) => s.id);
    return { run, asked };
  };
  const steps = [{ id: 'start', when: OFF_AIR }, { id: 'stop', when: LIVE }];
  const says = (states) => () => ({ json: async () => ({ states }) });
  const live = await held(says({ obsStreaming: true }));
  assert.deepEqual(await live.run(steps), ['stop']);
  assert.deepEqual(live.asked, ['/deck/states-now?of=obsStreaming']);
  assert.deepEqual(await live.run([{ id: 'plain' }]), ['plain']);
  assert.equal(live.asked.length, 1, 'a key with no condition asks nothing');
  assert.equal(await (await held(says({ obsStreaming: null }))).run(steps), undefined);
  assert.equal(await (await held(() => { throw new Error('offline'); })).run(steps), undefined);
});
