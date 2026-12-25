// "Add widget" in the layout dock (js/dashboard-layout/dock-and-presets.js, edit-dashboard.js). The "+" of a page is its
// empty space, and every starter page is full: a new install that pressed Edit dashboard had no way at
// all to add a widget (25 Dec 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';
import { makeDom } from './mini-dom.mjs';

const src = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

function dock({ pages, free, here = 'dashboard', canAdd = true }) {
  const { document, MutationObserver } = makeDom();
  const opened = [];
  const list = [...pages];
  const ctx = {
    document, MutationObserver, console, hubSettings: {}, t: (key) => key,
    DASHBOARD_LAYOUT_ICONS: { grip: '', collapse: '', add: '', reset: '', done: '' },
    createDashboardChip: (key, _title, _icon, run, cls = '') => {
      const chip = Object.assign(document.createElement('button'), { className: `layout-chip ${cls}`, textContent: key });
      chip.addEventListener('click', run);
      return chip;
    },
    dashboardPagesList: () => list.map((id) => ({ id })),
    addDashboardPage: () => { if (!canAdd) return null; list.push('page-new'); return 'page-new'; },
    resetDashboardLayout() {}, setDashboardLayoutEditMode() {},
    DashboardPager: { getCurrentPage: () => here },
    DashboardGrid: { fitsOnPage: (id, tile) => { assert.deepEqual({ ...tile }, { w: 6, h: 4 }); return free.includes(id); } },
    DashboardPalette: { open: (page, _anchor, opts) => opened.push({ page, pageFor: opts.pageFor }) },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(src('js/dashboard-layout/edit-dashboard.js'), ctx);
  vm.runInContext(src('js/dashboard-layout/dock-and-presets.js') + '\n;this.bar = buildDashboardDockBar(document.createElement("div"), true);', ctx);
  ctx.bar.querySelector('.layout-dock-add').click();
  return { list, palette: opened[0], bar: ctx.bar };
}

test('it is in the bar that is always there, before Reset and Done', () => {
  const { bar } = dock({ pages: ['dashboard'], free: [] });
  assert.deepEqual(bar.querySelectorAll('.layout-chip').map((n) => n.textContent.trim()).filter(Boolean), ['palette_title', 'layout_customize', 'layout_reset', 'layout_exit']);
});

test('a full page: the widget goes on a new one, made only when something is picked', () => {
  const { list, palette } = dock({ pages: ['dashboard'], free: [] });
  assert.equal(palette.page, 'dashboard');
  assert.deepEqual(list, ['dashboard'], 'the list closed with nothing picked leaves no empty page');
  assert.equal(palette.pageFor(), 'page-new');
});

test('this page when it has room, else the next that has, never one before it', () => {
  assert.equal(dock({ pages: ['a', 'b', 'c'], free: ['a', 'b', 'c'], here: 'b' }).palette.pageFor(), 'b');
  assert.equal(dock({ pages: ['a', 'b', 'c'], free: ['a', 'c'], here: 'b' }).palette.pageFor(), 'c');
  assert.equal(dock({ pages: ['a', 'b'], free: ['a'], here: 'b' }).palette.pageFor(), 'page-new');
});

test('at the limit of pages it goes on this one, as it always did', () => {
  assert.equal(dock({ pages: ['a', 'b'], free: [], here: 'a', canAdd: false }).palette.pageFor(), 'a');
});

test('the list asks where only when one is picked, whatever is picked', () => {
  const palette = src('js/grid/dashboard-palette.js');
  assert.match(palette, /pageFor = \(\) => pageId \} = opts \|\| \{\};/, 'the "+" of a page still means that page');
  for (const call of ['addWidgetToPage(id, pageFor())', 'addToPage(pkgId, pageFor())', 'addToPage(id, pageFor())']) assert.ok(palette.includes(call), call);
});
