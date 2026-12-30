// What the first question offers on this PC and what an answer does (js/first-run/usage-ask-plan.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const plan = require('../js/first-run/usage-ask-plan.js');

const screen = (id, name, more = {}) => ({
  id, name, label: 'Display ' + id, width: 2560, height: 1440, x: 0, y: 0, primary: false, edge: false, ...more,
});
const MAIN = screen('A', 'DELL', { primary: true });
const SIDE = screen('B', 'LG');
const EDGE = screen('C', 'XENEON EDGE', { width: 2560, height: 720, edge: true });
const SOLE_EDGE = { ...EDGE, primary: true };

test('the advice: widgets on one screen, the dashboard alone where it has a screen of its own', () => {
  assert.equal(plan.advice([]), 'widgets');
  assert.equal(plan.advice([MAIN]), 'widgets');
  assert.equal(plan.advice([MAIN, SIDE]), 'dashboard', 'nothing new over the desktop on day one');
  assert.equal(plan.advice([MAIN, EDGE]), 'dashboard');
  assert.equal(plan.advice([SOLE_EDGE]), 'dashboard');
});

test('the rows put the advice first; one screen offers both too, and the phone last', () => {
  assert.deepEqual(plan.cards([MAIN]), ['widgets', 'both', 'dashboard', 'phone']);
  assert.deepEqual(plan.cards([MAIN, SIDE]), ['dashboard', 'both', 'widgets']);
  assert.deepEqual(plan.cards([SOLE_EDGE]), ['dashboard', 'widgets', 'both', 'phone']);
});

test('the dashboard goes on the Edge, else on a screen of its own, else the only one', () => {
  assert.equal(plan.dashScreen([MAIN, SIDE, EDGE]), 'C');
  assert.equal(plan.dashScreen([MAIN, SIDE]), 'B');
  assert.equal(plan.dashScreen([MAIN]), 'A');
  assert.equal(plan.dashScreen([]), '');
  assert.equal(plan.dashScreen([{ ...MAIN, id: '' }, SIDE]), 'B', 'a display with no id can never be remembered');
});

test('the widgets go on the main screen, or the next when the dashboard took it', () => {
  assert.equal(plan.deskScreen([MAIN, SIDE], 'B'), 'A');
  assert.equal(plan.deskScreen([SIDE, MAIN], 'A'), 'B');
  assert.equal(plan.deskScreen([MAIN], 'A'), 'A', 'nowhere else to go');
  assert.equal(plan.deskScreen([], ''), '');
});

test('what each screen shows, on one screen and on three', () => {
  const one = [MAIN];
  assert.deepEqual(plan.scene({ mode: 'widgets', list: one, dash: 'A' }), ['widgets']);
  assert.deepEqual(plan.scene({ mode: 'dashboard', list: one, dash: 'A' }), ['window']);
  assert.deepEqual(plan.scene({ mode: 'both', list: one, dash: 'A' }), ['both'], 'the window and the widgets beside it');
  assert.deepEqual(plan.scene({ mode: 'phone', list: one, dash: 'A' }), ['widgets']);
  const three = [MAIN, SIDE, EDGE];
  assert.deepEqual(plan.scene({ mode: 'both', list: three, dash: 'C' }), ['widgets', 'plain', 'dash']);
  assert.deepEqual(plan.scene({ mode: 'both', list: three, dash: 'A' }), ['dash', 'widgets', 'plain']);
  assert.deepEqual(plan.scene({ mode: 'widgets', list: three, dash: 'C' }), ['widgets', 'plain', 'plain']);
  assert.deepEqual(plan.scene({ mode: 'dashboard', list: three, dash: 'C' }), ['plain', 'plain', 'dash']);
});

test('an answer with a screen names it; with one screen the shell needs no place', () => {
  assert.deepEqual(plan.answer({ mode: 'both', list: [MAIN, EDGE], dash: 'C' }), {
    usage: 'both', phone: false, browser: false, dash: 'C', desk: 'A', surface: { kind: 'screen', monitor: 'C', label: 'Display C', shape: '2560x720' },
  });
  assert.deepEqual(plan.answer({ mode: 'dashboard', list: [MAIN], dash: 'A' }), {
    usage: 'dashboard', phone: false, browser: false, dash: '', desk: 'A', surface: { kind: 'auto', monitor: '', label: '', shape: '' },
  });
  assert.deepEqual(plan.answer({ mode: 'widgets', list: [MAIN, SIDE], dash: 'B' }).surface, { kind: 'auto', monitor: '', label: '', shape: '' });
});

test('the phone is recorded as both and nothing on this PC moves', () => {
  const answer = plan.answer({ mode: 'phone', list: [MAIN], dash: 'A' });
  assert.equal(answer.usage, 'both');
  assert.equal(answer.phone, true);
  assert.equal(answer.dash, '');
  assert.deepEqual(answer.surface, { kind: 'both', monitor: '', label: '', shape: '' });
});

test('the starters: none for the dashboard, the exact action, a monitor only when the desk moved', () => {
  const list = [MAIN, SIDE];
  assert.deepEqual(plan.starters(plan.answer({ mode: 'dashboard', list, dash: 'B' }), list), []);
  const here = plan.starters(plan.answer({ mode: 'widgets', list, dash: 'B' }), list);
  assert.deepEqual(here.map((a) => a.widget), ['weather', 'media', 'system']);
  assert.deepEqual(here[0], { type: 'layerPlace', widget: 'weather', surface: 'desktop', position: 'top-right', size: 'medium' });
  const moved = plan.starters(plan.answer({ mode: 'both', list, dash: 'A' }), list);
  assert.ok(moved.every((a) => a.monitor === 'B'));
});

test('beside the dashboard the desktop gets at most two widgets, none the dashboard already shows', () => {
  const list = [MAIN, SIDE];
  const layout = { widgets: { media: { visible: true }, discord: { visible: true }, agenda: { visible: false } }, groups: { g: { members: ['system', 'media'] } } };
  const onPage = plan.shownOn(layout);
  assert.deepEqual(onPage.sort(), ['discord', 'media', 'system']);
  const both = plan.starters(plan.answer({ mode: 'both', list, dash: 'B' }), list, null, onPage);
  assert.deepEqual(both.map((a) => a.widget), ['weather']);
  const preset = { desk: ['tasks', 'calendar', 'weather'], hud: true };
  assert.deepEqual(plan.starters(plan.answer({ mode: 'both', list, dash: 'B' }), list, preset, []).map((a) => a.widget), ['tasks', 'calendar', 'perf'], 'two, then the frame counter over a game');
  assert.deepEqual(plan.starters(plan.answer({ mode: 'both', list, dash: 'B' }), list, { ...preset, tiles: ['calendar', 'tasks'] }, ['weather']).map((a) => a.widget), ['weather', 'perf'], 'not what the preset page shows; the page it replaces does not count');
  const only = plan.starters(plan.answer({ mode: 'widgets', list, dash: 'B' }), list, null, onPage);
  assert.deepEqual(only.map((a) => a.widget), ['weather', 'media', 'system'], 'widgets only: no dashboard to repeat');
  assert.deepEqual(plan.shownOn(null), []);
});

test('a monitor is called by its model; twins by size, then by number; no name, by size', () => {
  assert.equal(plan.nameOf(MAIN, [MAIN, SIDE]), 'DELL');
  const small = screen('D', 'DELL', { width: 1920, height: 1080 });
  assert.equal(plan.nameOf(small, [MAIN, small]), 'DELL 1920×1080');
  const twin = screen('E', 'DELL');
  assert.equal(plan.nameOf(twin, [MAIN, twin]), 'DELL 2');
  assert.equal(plan.nameOf({ ...MAIN, name: '' }, [MAIN]), '2560×1440');
});

test('the person chooses the widgets screen too, never under the dashboard', () => {
  const three = [MAIN, SIDE, EDGE];
  assert.equal(plan.deskScreen(three, 'C', 'B'), 'B', 'the screen tapped for them');
  assert.equal(plan.deskScreen(three, 'B', 'B'), 'A', 'not where the dashboard is');
  assert.equal(plan.deskScreen(three, 'C', 'gone'), 'A', 'a screen no longer there');
  assert.deepEqual(plan.scene({ mode: 'widgets', list: three, dash: 'C', desk: 'C' }), ['plain', 'plain', 'widgets'], 'widgets only: any screen, the Edge too');
  assert.deepEqual(plan.scene({ mode: 'both', list: three, dash: 'C', desk: 'B' }), ['plain', 'widgets', 'dash']);
  assert.equal(plan.answer({ mode: 'widgets', list: three, dash: 'C', desk: 'B' }).desk, 'B');
  assert.equal(plan.answer({ mode: 'both', list: three, dash: 'C', desk: 'B' }).desk, 'B');
  assert.equal(plan.answer({ mode: 'phone', list: [MAIN], dash: 'A', desk: 'A' }).desk, 'A');
  const placed = plan.starters(plan.answer({ mode: 'widgets', list: three, dash: 'C', desk: 'B' }), three);
  assert.ok(placed.every((a) => a.monitor === 'B'), 'the first widgets land there');
});

test('a tap places what the answer puts on a screen, and the other one makes room', () => {
  const three = [MAIN, SIDE, EDGE];
  assert.deepEqual(plan.tap({ mode: 'widgets', list: three, dash: 'C', desk: '', id: 'B' }), { dash: 'C', desk: 'B' });
  assert.deepEqual(plan.tap({ mode: 'dashboard', list: three, dash: 'C', desk: '', id: 'A' }), { dash: 'A', desk: '' });
  assert.deepEqual(plan.tap({ mode: 'both', list: three, dash: 'C', desk: '', what: 'dash', id: 'B' }), { dash: 'B', desk: '' });
  assert.deepEqual(plan.tap({ mode: 'both', list: three, dash: 'C', desk: '', what: 'desk', id: 'B' }), { dash: 'C', desk: 'B' });
  assert.deepEqual(plan.tap({ mode: 'both', list: three, dash: 'C', desk: 'B', what: 'desk', id: 'C' }), { dash: 'B', desk: 'C' }, 'widgets onto the dashboard: they swap');
  assert.deepEqual(plan.tap({ mode: 'both', list: three, dash: 'C', desk: 'B', what: 'dash', id: 'B' }), { dash: 'B', desk: 'C' }, 'and the other way');
  assert.deepEqual(plan.tap({ mode: 'widgets', list: [MAIN], dash: 'A', desk: '', id: 'A' }), { dash: 'A', desk: '' }, 'one screen: nothing to choose');
  assert.deepEqual(plan.tap({ mode: 'phone', list: three, dash: 'C', desk: '', id: 'B' }), { dash: 'C', desk: '' });
  assert.equal(plan.choosable('widgets', three), true);
  assert.equal(plan.choosable('phone', three), false);
});

test('the browser: widgets only in the app, the dashboard in a tab, nothing placed for it', () => {
  const list = [MAIN, SIDE];
  const answer = plan.answer({ mode: plan.BROWSER, list, dash: 'B' });
  assert.equal(answer.usage, 'widgets');
  assert.equal(answer.browser, true);
  assert.equal(answer.phone, false);
  assert.equal(answer.dash, '', 'the app takes no screen for a dashboard it does not show');
  assert.equal(answer.desk, 'A');
  assert.ok(plan.starters(answer, list).length > 0, 'the widgets still come');
});
