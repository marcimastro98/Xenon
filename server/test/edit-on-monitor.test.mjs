// "Edit on your monitor" (js/dashboard-layout/edit-on-monitor.js): who is offered it, the page it opens, and
// that the dashboard it is pressed on stops editing, or it would not take the changes made on the other one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';

const src = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const MAIN = { id: 'main', primary: true };
const EDGE = { id: 'edge', primary: false };

function dashboard({ native = true, displays = [MAIN, EDGE], active = 'edge', framed = false, name = '', available = true, answer = { ok: true }, frame = null, hydrated = true } = {}) {
  const calls = { asked: [], edit: [], toasts: [], opened: 0, page: '' };
  const load = [];
  const ctx = {
    URL, console: { warn() {} }, CustomEvent, setTimeout: () => {}, t: (k) => k, name, frameElement: frame,
    location: { origin: 'http://127.0.0.1:3030' }, innerWidth: 1, innerHeight: 1, _hubHydratedFromServer: hydrated,
    addEventListener: (type, fn) => { if (type === 'load') load.push(fn); },
    fetch: async (url, o) => { calls.asked.push([url, JSON.parse(o.body)]); return { ok: true, json: async () => answer }; },
    setDashboardLayoutEditMode: (on) => calls.edit.push(on),
    createDashboardChip: (label, title, icon, run) => ({ label, run }),
    EditDashboard: { available: () => available, open: () => { calls.opened++; } },
    XenonNative: { isNative: native, displayState: () => ({ displays, active }) },
    XenonPageZoom: { viewport: () => ({ width: 1706.7, height: 480 }) },
    DashboardPager: { getCurrentPage: () => 'page-2', goToPage: (id) => { calls.page = id; } },
    XenonToast: { show: (o) => calls.toasts.push(o) },
  };
  ctx.window = ctx;
  ctx.self = ctx;
  ctx.top = framed ? {} : ctx;
  vm.createContext(ctx);
  vm.runInContext(src('js/dashboard-layout/edit-on-monitor.js'), ctx);
  return { api: ctx.EditOnMonitor, calls, load: () => load.forEach((fn) => fn()) };
}

test('offered on a second screen, never where there is no larger one to go to', () => {
  assert.equal(dashboard().api.offered(), true);
  assert.equal(dashboard({ native: false, framed: true }).api.offered(), true, 'inside iCUE');
  assert.equal(dashboard({ active: 'main' }).api.offered(), false, 'already on the main monitor');
  assert.equal(dashboard({ displays: [MAIN], active: 'main' }).api.offered(), false, 'one screen');
  assert.equal(dashboard({ native: false }).api.offered(), false, 'a browser tab');
  assert.equal(dashboard({ available: false }).api.offered(), false, 'a phone, or widgets only');
  assert.equal(dashboard({ native: false, framed: true, name: 'xenon-edit-screen' }).api.offered(), false, 'the editor itself');
});

test('it opens the page with this screen\'s layout size and page, then stops editing here', async () => {
  const { api, calls } = dashboard();
  await api.dockKeys()[0].run();
  assert.deepEqual(calls.asked, [['/actions/run', { type: 'openUrl', url: 'http://127.0.0.1:3030/edit-screen?w=1707&h=480&page=page-2' }]]);
  assert.deepEqual(calls.edit, [false]);
  assert.equal(calls.toasts[0].type, 'success');
});

test('a browser that does not open: the address to type, and editing goes on here', async () => {
  const { api, calls } = dashboard({ answer: { ok: false } });
  await api.open();
  assert.deepEqual(calls.edit, []);
  assert.deepEqual({ ...calls.toasts[0] }, { type: 'error', title: 'edit_monitor_failed', message: 'http://127.0.0.1:3030/edit-screen?w=1707&h=480&page=page-2' });
});

test('in the frame it goes to the page and edits, only once the settings came from the engine', () => {
  const sent = [];
  const frame = { dataset: { page: 'page-2' }, dispatchEvent: (e) => sent.push([e.type, e.detail]) };
  const ready = dashboard({ name: 'xenon-edit-screen', framed: true, frame });
  ready.load();
  assert.deepEqual([ready.calls.page, ready.calls.opened], ['page-2', 1]);
  ready.api.editing(false);
  assert.deepEqual(sent, [['xenon-editing', false]]);
  const early = dashboard({ name: 'xenon-edit-screen', framed: true, frame, hydrated: false });
  early.load();
  assert.equal(early.calls.opened, 0);
});

test('opened only to look, the frame says it is ready and stays out of edit mode', () => {
  const sent = [];
  const frame = { dataset: { look: '1' }, dispatchEvent: (e) => sent.push([e.type, e.detail]) };
  const { calls, load } = dashboard({ name: 'xenon-edit-screen', framed: true, frame });
  load();
  assert.equal(calls.opened, 0);
  assert.deepEqual(sent, [['xenon-editing', false]]);
});

test('the page goes out with versions on its files, like every dashboard page', async () => {
  const { routes } = createRequire(import.meta.url)('../grid/routes-edit-screen.js');
  let sent = '';
  await routes['GET /edit-screen']({}, {}, { sendPage: async (html) => { sent = html; } });
  assert.match(sent, /js\/dashboard-layout\/edit-screen-page\.js/);
});

test('the page, the frame\'s scripts and the zoom agree on the frame\'s name', () => {
  assert.match(src('edit-screen.html'), /<iframe id="es-frame" name="xenon-edit-screen"/);
  assert.match(src('js/grid/page-zoom.js'), /window\.name === 'xenon-edit-screen'/);
});
