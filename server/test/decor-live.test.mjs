// Decorations that follow the PC: what each `when` waits for, how long an edge bar is, and what a
// saved style keeps of them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Live = require('../js/look/decor-live-model.js');
const Schema = require('../js/look/tile-decor-schema.js');
const DI = require('../js/dashboard-instances.js');
const Ask = require('../js/look/tile-ask.js');
const Work = require('../js/look/tile-style-decor-model.js');
const Presets = require('../js/look/tile-decor-presets.js');

const NOW = Date.parse('2026-01-10T10:00:00Z');
const at = (last, sky = '') => ({ last, now: NOW, sky });
const timer = (over = {}) => ({ kind: 'timer', status: 'running', durationSecs: 600, startedAt: NOW - 150000, ...over });

test('every name a style can hold is one the page knows how to follow', () => {
  assert.deepEqual(Object.keys(Live.HOLDS).sort(), [...Schema.TILE_DECOR_WHENS].sort());
  for (const name of Schema.TILE_BAR_FOLLOWS) assert.ok('level' in Live.follow(name, at({})), name);
});

test('hot starts at 85 degrees and ends under 80, on the warmer of the two', () => {
  const heat = (gpuTemp) => at({ sensors: { cpuTemp: 50, gpuTemp } });
  assert.deepEqual([84, 85].map((t) => Live.holds('hot', heat(t))), [false, true]);
  assert.deepEqual([82, 79].map((t) => Live.holds('hot', heat(t), true)), [true, false]);
  assert.equal(Live.holds('hot', at({ sensors: {} })), false, 'a PC without temperatures is never hot');
});

test('rain, music, a timer and an event close by', () => {
  assert.deepEqual(['state-rain', 'state-storm', 'state-snow', ''].map((sky) => Live.holds('rain', at({}, sky))), [true, true, false, false]);
  assert.equal(Live.holds('music', at({ media: { active: true, playbackStatus: 'Playing' } })), true);
  assert.equal(Live.holds('music', at({ media: { active: true, playbackStatus: 'Paused' } })), false);
  assert.equal(Live.holds('timer', at({ timers: [timer()] })), true);
  assert.equal(Live.holds('timer', at({ timers: [timer({ status: 'paused', pausedElapsed: 10 })] })), false);
  const event = (mins, over) => at({ agenda: [{ title: 'Call', startsAt: new Date(NOW + mins * 60000).toISOString(), ...over }] });
  assert.deepEqual([14, 16].map((mins) => Live.holds('event', event(mins))), [true, false]);
  assert.equal(Live.holds('event', event(-5, { allDay: true, endsAt: new Date(NOW + 1e7).toISOString() })), false, 'a whole day is not close by');
});

test('the edge wears down with the timer and is not there without one', () => {
  assert.equal(Live.follow('timer', at({ timers: [timer()] })).level, 0.75);
  assert.equal(Live.follow('timer', at({ timers: [] })).level, null);
  assert.deepEqual(Live.follow('gpu', at({ sensors: { gpu: 40, gpuTemp: 91 } })), { level: 0.4, hot: true });
});

test('a saved style keeps them, and drops what it does not know', () => {
  const kept = DI.normalizeTileDecor({
    frame: { preset: 'hud', when: 'music' }, overlays: [{ preset: 'umbrella', when: 'rain' }, { preset: 'sun', when: 'full-moon' }],
    glow: { inner: 10, when: 'hot' }, bar: { side: 'around', follow: 'timer', length: 40, align: 'end' },
  });
  assert.deepEqual([kept.frame.when, kept.overlays[0].when, kept.overlays[1].when, kept.glow.when], ['music', 'rain', undefined, 'hot']);
  assert.deepEqual(kept.bar, { side: 'around', follow: 'timer' });
  assert.equal(DI.normalizeTileDecor({ bar: { side: 'top', follow: 'moon' } }).bar.follow, undefined);
  // A look worn and saved is the look: what the window leaves out is what the page draws anyway.
  for (const look of Presets.TILE_DECOR_LOOKS) assert.deepEqual(DI.normalizeTileDecor(Work.compactDecor(Work.decorWorkingCopy(look.decor))).bar, DI.normalizeTileDecor(look.decor).bar, look.id);
});

test('Bit: an umbrella for the rain, a border that wears down, a glow for the heat', () => {
  const made = (ask) => {
    assert.equal(Ask.requestMiss(ask), null);
    const work = { decor: Work.decorWorkingCopy(null), shape: {}, controls: {} };
    return Ask.apply(work, ask).decor;
  };
  assert.equal(made({ stickers: [{ sticker: 'umbrella', when: 'rain' }] }).overlays[0].when, 'rain');
  assert.deepEqual((({ side, follow }) => [side, follow])(made({ edge_bar_follows: 'timer' }).bar), ['around', 'timer']);
  const glow = made({ glow_when: 'hot' }).glow;
  assert.ok(glow.inner && glow.when === 'hot', 'a moment alone is a glow too');
  assert.equal(Ask.requestMiss({ glow_when: 'sunset' }).error, 'unknown_glow_when');
  assert.equal(Ask.requestMiss({ stickers: [{ sticker: 'umbrella', when: 'snowstorm' }] }).error, 'unknown_when');
});
