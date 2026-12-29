import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { clampPageIndex, resolvePageId, shouldPageOnWheel, computeActivePages, computeParkedIndices, restsOnPage } = require('../js/grid/dashboard-pager.js');

test('computeParkedIndices: every active page except the current one', () => {
  const pages = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(computeParkedIndices(pages, 0), [1, 2]);
  assert.deepEqual(computeParkedIndices(pages, 1), [0, 2]);
});

test('computeParkedIndices: inactive pages are never parked (they are display:none already)', () => {
  const pages = [{ id: 'a' }, { id: 'b', active: false }, { id: 'c' }];
  assert.deepEqual(computeParkedIndices(pages, 0), [2]);
});

test('computeParkedIndices: tolerates empty and malformed input', () => {
  assert.deepEqual(computeParkedIndices([], 0), []);
  assert.deepEqual(computeParkedIndices(null, 0), []);
  assert.deepEqual(computeParkedIndices([null, { id: 'b' }], 1), []);
});

test('clampPageIndex keeps index inside [0, count-1]', () => {
  assert.equal(clampPageIndex(-2, 3), 0);
  assert.equal(clampPageIndex(0, 3), 0);
  assert.equal(clampPageIndex(2, 3), 2);
  assert.equal(clampPageIndex(9, 3), 2);
  assert.equal(clampPageIndex(0, 0), 0);
});

test('resolvePageId maps an id to its index, -1 when unknown', () => {
  const pages = [{ id: 'dashboard' }, { id: 'lighting' }];
  assert.equal(resolvePageId('dashboard', pages), 0);
  assert.equal(resolvePageId('lighting', pages), 1);
  assert.equal(resolvePageId('nope', pages), -1);
});

test('shouldPageOnWheel only pages on a clear horizontal intent', () => {
  assert.equal(shouldPageOnWheel({ deltaX: 60, deltaY: 0, shiftKey: false }), 1);
  assert.equal(shouldPageOnWheel({ deltaX: -60, deltaY: 0, shiftKey: false }), -1);
  assert.equal(shouldPageOnWheel({ deltaX: 0, deltaY: 60, shiftKey: true }), 1);
  assert.equal(shouldPageOnWheel({ deltaX: 0, deltaY: 60, shiftKey: false }), 0);
  assert.equal(shouldPageOnWheel({ deltaX: 3, deltaY: 0, shiftKey: false }), 0);
});

test('computeActivePages: editing shows all pages in declared order', () => {
  const all = ['dashboard', 'lighting'];
  const widgets = { media: { visible: true, page: 'dashboard' } };
  assert.deepEqual(computeActivePages(all, widgets, true), ['dashboard', 'lighting']);
});

test('computeActivePages: not editing hides pages with no visible widget', () => {
  const all = ['dashboard', 'lighting'];
  const widgets = {
    media: { visible: true, page: 'dashboard' },
    lighting: { visible: false, page: 'lighting' },
  };
  assert.deepEqual(computeActivePages(all, widgets, false), ['dashboard']);
});

test('computeActivePages: a page with a visible widget stays', () => {
  const all = ['dashboard', 'lighting'];
  const widgets = {
    media: { visible: true, page: 'dashboard' },
    lighting: { visible: true, page: 'lighting' },
  };
  assert.deepEqual(computeActivePages(all, widgets, false), ['dashboard', 'lighting']);
});

test('restsOnPage: true only on a page, within 2 px of zoom rounding', () => {
  const stops = [0, 1654, 3308];
  assert.equal(restsOnPage(0, stops), true);
  assert.equal(restsOnPage(1655.5, stops), true);
  assert.equal(restsOnPage(1650, stops), false);
  assert.equal(restsOnPage(800, stops), false);
});

test('restsOnPage: nothing to compare means nothing to wait for', () => {
  assert.equal(restsOnPage(300, []), true);
  assert.equal(restsOnPage(NaN, [0, 10]), true);
  assert.equal(restsOnPage(300, null), true);
});

// Layout mode manages pages from the tools beside the dots. A bar without dots
// ("Page dots" off, a music takeover, or the top bar hidden) left no way to
// rename, move or remove a page.
test('the page tools stay reachable in Layout mode when the dots are not in the bar', async () => {
  const { readFileSync } = await import('./browser-source.mjs');
  const read = (p) => readFileSync(fileURLToPath(new URL('../' + p, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
  const pager = read('js/grid/dashboard-pager.js');
  assert.match(pager, /const DOCK_TOOLS_ID = 'layout-dock-page-tools';/);
  // In the dock the pages come too, by name, so a move or a removal shows.
  assert.match(pager, /const dock = document\.getElementById\(DOCK_TOOLS_ID\);\s*if \(dock\) dock\.replaceChildren\(\.\.\.active\.map\(\(page\) => navDot\(page, pages\.indexOf\(page\), true\)\), tools\); else dotsHost\.appendChild\(tools\);/);
  assert.match(pager, /function navDot\(page, i, labelled = labelsEnabled\(\)\) \{/);
  // Under 900 px the full bar in Layout mode takes two rows; a phone shows no empty Pages section.
  assert.match(read('components/Topbar/Topbar.css'), /@media \(max-width: 900px\) \{\s*body\.layout-editing:not\(\[data-panel\]\):not\(\.topbar-minimal\) \.topbar \{\s*grid-template-columns: minmax\(0, 1fr\) auto;\s*grid-template-areas: "quick actions" "clock clock";/);
  assert.match(read('components/PhoneView/PhoneViewDock.css'), /\.is-phone \.layout-dock-section:has\(> \.layout-dock-page-tools\) \{ display: none; \}/);
  assert.match(pager, /renderDots, DOCK_TOOLS_ID,/);
  const dock = read('js/dashboard-layout/presets-section-and-tile-decor.js');
  assert.match(dock, /if \(layout\.topbarHidden === true && window\.DashboardPager\) \{[^}]*pageTools\.id = window\.DashboardPager\.DOCK_TOOLS_ID;\s*appendDashboardDockSection\(dockBody, 'layout_pages', pageTools\);/);
  // The dock is built before it re-renders the dots, so its host is there to fill.
  assert.ok(dock.indexOf("'layout_pages'") < dock.indexOf('window.DashboardPager.renderDots();'));
  const css = read('components/DashboardPager/DashboardPager.css');
  assert.match(css, /html:not\(\.is-phone\) body\.layout-editing \.pager-dots\.topbar-item-hidden,\s*html:not\(\.is-phone\) body\.topbar-minimal\.layout-editing \.topbar-mini > \.pager-dots\.island-seg-hidden \{\s*display: inline-flex !important;/);
  const { appStringsSource } = await import('./i18n-source.mjs');
  assert.equal((appStringsSource().match(/\blayout_pages:/g) || []).length, 11);
});

// The tools themselves (js/dashboard-pages/dashboard-pages.js): each acts on the page they were built for.
test('the page tools move, rename, remove and add, and say when a move or a removal cannot happen', async () => {
  const { readFileSync } = await import('./browser-source.mjs');
  const vm = await import('node:vm');
  const el = (tag) => ({
    tag, children: [], attrs: {}, listeners: {}, className: '', disabled: false, title: '',
    setAttribute(k, v) { this.attrs[k] = v; }, appendChild(c) { this.children.push(c); }, append(...c) { this.children.push(...c); },
    addEventListener(type, fn) { this.listeners[type] = fn; },
  });
  const calls = [];
  // The reader hands over the whole split script (dashboard-pages/pager.js too): its page
  // functions are swapped for recorders once it has run.
  const stubs = {
    settingsPrompt: async (o) => { calls.push(['prompt', o.value]); return 'Games'; },
    storedPageName: (id) => 'name of ' + id,
    renameDashboardPage: (id, name) => calls.push(['rename', id, name]),
    moveDashboardPage: (id, dir) => calls.push(['move', id, dir]),
    removeDashboardPage: (id, opts) => calls.push(['remove', id, opts === undefined]),
    addDashboardPage: () => calls.push(['add']),
  };
  const ctx = { console, t: (k) => k, window: {}, document: { createElement: el, createElementNS: (ns, tag) => el(tag) } };
  vm.createContext(ctx);
  vm.runInContext(readFileSync(fileURLToPath(new URL('../js/dashboard-pages/dashboard-pages.js', import.meta.url)), 'utf8'), ctx);
  Object.assign(ctx, stubs);
  const tools = ctx.window.DashboardPages.tools({ id: 'page-b', position: 1, count: 3 });
  assert.equal(tools.className, 'pager-page-tools');
  const [left, right, rename, remove, add] = tools.children;
  assert.deepEqual(tools.children.map((b) => b.className).join(), 'pager-page-btn pager-page-move,pager-page-btn pager-page-move,pager-page-btn pager-page-rename,pager-page-btn pager-page-remove,pager-page-btn pager-page-add');
  assert.deepEqual(tools.children.map((b) => b.attrs['aria-label']).join(), 'layout_move_page_left,layout_move_page_right,layout_rename_page,layout_remove_page,layout_add_page');
  assert.ok(tools.children.every((b) => !b.disabled));
  left.listeners.click(); right.listeners.click(); remove.listeners.click(); add.listeners.click();
  rename.listeners.click();
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(calls.map((c) => c.join()), ['move,page-b,-1', 'move,page-b,1', 'remove,page-b,true', 'add', 'prompt,name of page-b', 'rename,page-b,Games']);
  const first = ctx.window.DashboardPages.tools({ id: 'page-a', position: 0, count: 1 }).children;
  assert.deepEqual(first.map((b) => b.disabled).join(), 'true,true,false,true,false', 'the only page: no move, no removal');
});

// A plain mouse wheel turns a page only where nothing else wants it.
const { plainWheel, scrollsUpDown } = require('../js/grid/pager-gestures.js');

const wheel = (deltaY, over = {}) => ({ deltaX: 0, deltaY, deltaMode: 0, shiftKey: false, ctrlKey: false, metaKey: false, ...over });

test('plainWheel reads an unmodified up-or-down wheel, in pixels or in lines', () => {
  assert.equal(plainWheel(wheel(100)), 100);
  assert.equal(plainWheel(wheel(-100)), -100);
  assert.equal(plainWheel(wheel(3, { deltaMode: 1 })), 120);
});

test('plainWheel leaves Shift, zoom and sideways scrolling to the others', () => {
  assert.equal(plainWheel(wheel(100, { shiftKey: true })), 0);
  assert.equal(plainWheel(wheel(100, { ctrlKey: true })), 0);
  assert.equal(plainWheel(wheel(100, { metaKey: true })), 0);
  assert.equal(plainWheel(wheel(10, { deltaX: 60 })), 0);
  // The pager's own listener already pages on this much sideways: never two pages for one event.
  assert.equal(plainWheel(wheel(100, { deltaX: 30 })), 0);
  assert.equal(plainWheel(wheel(100, { deltaX: 3 })), 100);
});

test('scrollsUpDown keeps the wheel for whatever scrolls under the pointer', () => {
  const root = { scrollHeight: 800, clientHeight: 800, parentElement: null, overflowY: 'visible' };
  const node = (scrollHeight, overflowY, parentElement = root) => ({ scrollHeight, clientHeight: 800, parentElement, overflowY, ownerDocument: { scrollingElement: root } });
  root.ownerDocument = { scrollingElement: root };
  const styleOf = (el) => el;
  assert.equal(scrollsUpDown(node(800, 'auto'), styleOf), false);
  assert.equal(scrollsUpDown(node(1200, 'auto'), styleOf), true);
  assert.equal(scrollsUpDown(node(1200, 'hidden'), styleOf), false);
  assert.equal(scrollsUpDown(node(800, 'visible', node(1200, 'scroll')), styleOf), true);
  // A narrow screen: the document itself scrolls, with no overflow of its own set.
  root.scrollHeight = 1600;
  assert.equal(scrollsUpDown(node(800, 'visible'), styleOf), true);
});
