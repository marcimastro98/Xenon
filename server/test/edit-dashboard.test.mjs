// "Edit dashboard" (js/dashboard-layout/edit-dashboard.js): its rows in Settings, and the guide a
// new install gets until the dashboard was edited once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { makeDom, settle } from './mini-dom.mjs';

const src = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const CODE = src('js/dashboard-layout/edit-dashboard.js');

function load({ settings = {}, more = {}, phone = false } = {}) {
  const { document, MutationObserver } = makeDom();
  if (phone) document.documentElement.classList.add('is-phone');
  const log = [];
  const make = (tag, set = {}) => Object.assign(document.createElement(tag), set);
  const overlay = make('div', { id: 'settings-overlay', hidden: true });
  const content = make('div', { id: 'settings-content' });
  content.dataset.cat = 'screens';
  const place = make('div', { id: 'settings-place' });
  const general = make('div', { className: 'settings-group' });
  general.dataset.dashCard = '';
  general.dataset.settingsCat = 'general';
  general.append(make('div', { className: 'settings-group-head' }), make('div', { className: 'settings-row' }));
  content.append(place, general);
  overlay.append(content);
  document.body.append(overlay);
  const ctx = {
    document, MutationObserver, console, t: (key) => 'T:' + key,
    hubSettings: { usageMode: 'dashboard', editGuide: '', ...settings },
    normalizeSettings: (s) => s,
    saveHubSettings: () => log.push('save:' + ctx.hubSettings.editGuide),
    closeSettings: () => log.push('close'),
    setDashboardLayoutEditMode: (on) => log.push('edit:' + on),
    UsageMode: { widgetsOnly: (mode) => mode === 'widgets' },
    TopbarMinimal: { syncGuide: () => log.push('rail') },
    BitWelcome: { refresh: () => log.push('bit') },
    ...more,
  };
  ctx.window = ctx;
  vm.runInNewContext(CODE, ctx);
  const show = async (on = true) => { overlay.hidden = !on; await settle(5); };
  const rows = () => content.querySelectorAll('.settings-edit-dashboard-row');
  return { ctx, log, content, place, general, show, rows, api: ctx.EditDashboard };
}

test('the first row of Screens and of General, Dashboard: one each, however often Settings opens', async () => {
  const p = load();
  assert.equal(p.rows().length, 0, 'nothing is built before Settings opens');
  await p.show();
  await p.show(false);
  await p.show();
  assert.equal(p.rows().length, 2);
  const card = p.content.children[0];
  assert.equal(card.dataset.settingsCat, 'screens');
  assert.equal(card.hidden, false);
  assert.equal(p.content.children[1], p.place, 'over the Screens page');
  assert.ok(p.general.children[1].className.includes('settings-edit-dashboard-row'), 'right under the title');
});

test('the Screens card waits hidden when Settings opens on another page', async () => {
  const p = load();
  p.content.dataset.cat = 'general';
  await p.show();
  assert.equal(p.content.children[0].hidden, true);
});

test('its button closes Settings and starts editing', async () => {
  const p = load();
  await p.show();
  p.rows()[0].querySelector('button').click();
  assert.deepEqual(p.log, ['close', 'edit:true']);
});

test('no row, and nothing to open, where there is no dashboard to edit', async () => {
  const cases = [
    { settings: { usageMode: 'widgets' } },
    { more: { __xenonRemote: true } },
    { more: { isLayerPage: () => true } },
    { phone: true },
    { more: { setDashboardLayoutEditMode: undefined } },
  ];
  for (const c of cases) {
    const p = load({ ...c, settings: { editGuide: 'on', ...c.settings } });
    await p.show();
    p.api.open();
    assert.deepEqual([p.rows().length, p.api.available(), p.api.guiding(), p.log.length], [0, false, false, 0], JSON.stringify(c));
  }
});

test('turning "widgets only" on takes the rows away at the next opening', async () => {
  const p = load();
  await p.show();
  await p.show(false);
  p.ctx.hubSettings.usageMode = 'widgets';
  await p.show();
  assert.equal(p.rows().length, 0);
  assert.equal(p.content.children[0], p.place, 'no empty card stays');
});

test('the first time the dashboard is edited is counted, with or without the guide', () => {
  const marks = [];
  const p = load({ more: { XenonUsageMarks: { mark: (id) => marks.push(id) } } });
  p.api.editing(false);
  assert.deepEqual(marks, []);
  p.api.editing(true);
  assert.deepEqual(marks, ['start.edit']);
});

test('the guide goes from never to on to done, and never starts twice', () => {
  const p = load();
  p.api.endGuide();
  assert.deepEqual(p.log, [], 'nothing to end');
  p.api.startGuide();
  assert.equal(p.api.guiding(), true);
  assert.deepEqual(p.log.splice(0), ['save:on', 'rail', 'bit']);
  p.api.endGuide();
  assert.deepEqual(p.log.splice(0), ['save:done', 'rail', 'bit']);
  p.api.startGuide();
  p.api.endGuide();
  assert.deepEqual([p.api.guiding(), p.log.length], [false, 0]);
});

test('edit mode during the guide: Bit goes on from there, and coming out ends it', () => {
  const shown = [];
  const p = load({ settings: { editGuide: 'on' }, more: { FirstWidget: { show: () => shown.push(true) } } });
  p.api.editing(true);
  assert.deepEqual([shown.length, p.api.guiding(), p.log.splice(0)], [1, true, ['rail']], 'the first widget is still to place');
  p.api.editing(false);
  assert.deepEqual([p.ctx.hubSettings.editGuide, p.api.guiding()], ['done', false]);
  p.api.editing(true);
  assert.equal(shown.length, 1, 'known already: never again');
  assert.match(src('js/dashboard-layout/edit-mode.js'), /if \(was !== dashboardLayoutEditing\) window\.EditDashboard\?\.editing\(dashboardLayoutEditing\);/);
});

test('the guide loads its script once, only while it is on, and the rail is let go in edit mode', () => {
  const rail = () => ({ classList: { on: null, toggle(_c, on) { this.on = on; }, contains() { return this.on; } }, offsetWidth: 0 });
  const p = load({ settings: { editGuide: '' }, more: { ResizeObserver: class { observe() {} disconnect() {} } } });
  p.ctx.document.head = p.ctx.document.createElement('head');
  const scripts = () => p.ctx.document.head.children.map((n) => n.src);
  p.api.guideRail(null, {});
  assert.deepEqual(scripts(), []);
  p.ctx.hubSettings.editGuide = 'on';
  const right = rail();
  const calls = { open() {}, letGo() {} };
  p.api.guideRail(right, calls);
  p.api.guideRail(right, calls);
  assert.deepEqual([scripts(), right.classList.on], [['js/first-run/first-widget.js'], true]);
  p.ctx.document.body.classList.add('layout-editing');
  p.api.guideRail(right, calls);
  assert.equal(right.classList.on, false, 'the way in is behind them');
});

test('a page left open cannot bring a finished guide back', () => {
  assert.match(src('settings/keep-stored-on-save.js'), /if \(prev\.editGuide === 'done'\) incoming\.editGuide = 'done';/);
});
