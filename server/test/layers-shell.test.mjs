// The main dashboard driving the shell's layer windows (js/layers-shell/layers-shell.js):
// what it sends, when it stays quiet, and the report that keeps the `layers`
// probe honest. The shell side is unit-tested in apps/native (layers/spec.rs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from './native-source.mjs'; // browser files too: it reads them through ./browser-source.mjs
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { engineSource } from './engine-source.mjs';

const require = createRequire(import.meta.url);
const LayersModel = require('../js/layers/layers-model.js');
const UsageMode = require('../js/first-run/usage-mode.js');
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const SRC = read('../js/layers-shell/layers-shell.js');
const BRIDGE = read('../js/native-bridge.js');
const AFTER_LOAD_AT = BRIDGE.indexOf('function afterLoad(');
const AFTER_LOAD = BRIDGE.slice(AFTER_LOAD_AT, BRIDGE.indexOf('\n  }\n', AFTER_LOAD_AT) + 4);

const W = (over = {}) => ({ id: 'lw_aaaa0001', kind: 'tile', widget: 'weather', surface: 'desktop', rect: { x: 0.1, y: 0.2, w: 0.3, h: 0.3 }, ...over });

function boot({ search = '', native = true, caps = { layers: true, displays: [{ id: '\\\\.\\DISPLAY1', primary: true }, { id: '\\\\.\\DISPLAY2' }] }, layers, readyState = 'complete', driver = false, settings = {} } = {}) {
  const timers = [];
  const intervals = [];
  const signals = [];
  const posts = [];
  const replaced = [];
  const location = { search, replace: (u) => replaced.push(u) };
  Object.defineProperty(location, 'href', { set: (v) => signals.push(v), get: () => '' });
  // A `load` listener is never called: in the shell another signal may have
  // cancelled the event, and the sync must not depend on it.
  const heard = {};
  const window = { location, __XENON_NATIVE__: native, __XENON_NATIVE_CAPS__: caps, LayersModel, UsageMode, addEventListener: (type, fn) => { (heard[type] ||= []).push(fn); } };
  const stateListeners = [];
  const document = {
    readyState,
    documentElement: { hasAttribute: (name) => driver && name === 'data-shell-driver' },
    addEventListener: (type, fn) => { if (type === 'readystatechange') stateListeners.push(fn); },
    removeEventListener: (type, fn) => { const i = stateListeners.indexOf(fn); if (i >= 0) stateListeners.splice(i, 1); },
  };
  const ctx = {
    window,
    document,
    hubSettings: { layers, ...settings },
    SERVER: 'http://127.0.0.1:3030',
    URLSearchParams,
    console: { warn() {} },
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
    clearTimeout() {},
    setInterval: (fn) => { intervals.push(fn); return intervals.length; },
    fetch: async (url, opts) => { posts.push({ url, body: JSON.parse(opts.body) }); return { ok: true }; },
  };
  vm.createContext(ctx);
  window.XenonNative = { afterLoad: vm.runInContext(`(${AFTER_LOAD})`, ctx) };
  vm.runInContext(SRC, ctx);
  const flush = () => { while (timers.length) timers.shift()(); };
  const finishLoading = () => { document.readyState = 'complete'; for (const fn of stateListeners.slice()) fn(); };
  const sent = () => signals.map((s) => {
    assert.match(s, /^xenon-app:layers-sync\?d=/);
    return JSON.parse(decodeURIComponent(s.slice('xenon-app:layers-sync?d='.length)));
  });
  const fire = (type) => (heard[type] || []).forEach((fn) => fn());
  return { shell: window.LayersShell, ctx, flush, finishLoading, sent, signals, posts, intervals, replaced, fire };
}

test('a visit from "widgets only" stays until the mode changes, then the window is a normal dashboard', () => {
  const layers = { enabled: true, widgets: [W()] };
  const visit = boot({ search: '?shell=main&full=1', layers, settings: { usageMode: 'widgets' } });
  visit.shell.sync();
  visit.flush();
  assert.deepEqual(visit.replaced, [], 'the user asked for this dashboard');
  visit.ctx.hubSettings.usageMode = 'both';
  visit.shell.sync();
  assert.deepEqual(visit.replaced, ['/?shell=main']);

  const early = boot({ search: '?shell=main&full=1', layers, settings: { usageMode: '' } });
  early.shell.sync();
  assert.deepEqual(early.replaced, [], 'the defaults read empty before the settings arrive');

  const plain = boot({ search: '?shell=main', layers, settings: { usageMode: 'widgets' } });
  plain.shell.sync();
  assert.deepEqual(plain.replaced, ['/?shell=main'], 'the dashboard without a visit gives way to the driver');
});

test('a stale local copy of the settings never bounces the dashboard: only the server decides', () => {
  // "Both" chosen after a visit: this browser's copy still says "widgets", and
  // leaving on it reloaded the page before the server could answer, forever.
  const layers = { enabled: true, widgets: [W()] };
  const stale = boot({ search: '?shell=main', layers, settings: { usageMode: 'widgets' } });
  stale.ctx._hubHydratedFromServer = false;
  stale.shell.sync();
  assert.deepEqual(stale.replaced, [], 'nothing moves before the server answered');
  stale.ctx._hubHydratedFromServer = true;
  stale.ctx.hubSettings.usageMode = 'both';
  stale.shell.sync();
  assert.deepEqual(stale.replaced, []);
  stale.ctx.hubSettings.usageMode = 'widgets';
  stale.shell.sync();
  assert.deepEqual(stale.replaced, ['/?shell=main'], 'a real switch still goes to the driver');
});

test('a "widgets only" first run waits for the end of the birth of Bit before the page leaves for the driver', () => {
  const layers = { enabled: true, widgets: [W()] };
  const first = boot({ search: '?shell=main', layers, settings: { usageMode: 'widgets' } });
  let meeting = true;
  first.ctx.window.BitCompanion = { meeting: () => meeting };
  first.shell.sync();
  assert.deepEqual(first.replaced, [], 'the stage is up, or about to be');
  assert.equal(first.shell.leaving(), false);
  meeting = false;
  first.fire('xenon-bit-birth'); // its stage let go (birth.js)
  assert.deepEqual(first.replaced, ['/?shell=main']);
  assert.equal(first.shell.leaving(), true, 'the stage stays until the page is gone');
});

test('it waits for the first widget of their own too, and leaves when that is over', () => {
  const first = boot({ search: '?shell=main', layers: { enabled: true, widgets: [W()] }, settings: { usageMode: 'widgets' } });
  let holding = true;
  first.ctx.window.XenonFirstMake = { holds: () => holding };
  first.shell.sync();
  first.fire('xenon-bit-birth');
  assert.deepEqual(first.replaced, [], 'Bit is born, the widget comes next');
  holding = false;
  first.fire('xenon-first-make');
  assert.deepEqual(first.replaced, ['/?shell=main']);
});

test('the picture of an attached app stays out of the spec, which travels in an address', () => {
  const icon = 'data:image/png;base64,AAAA';
  const { shell } = boot();
  const spec = shell.specFor({ enabled: true, widgets: [W({ id: 'lw_aaaa0009', widget: 'notes', surface: 'anchor', anchor: { app: 'Spotify', corner: 'tr', icon } })] });
  assert.equal(spec.surfaces[0].anchor.app, 'Spotify');
  assert.ok(!JSON.stringify(spec).includes('base64'));
});

test('one window per layer per monitor, and one per anchored widget', () => {
  const { shell } = boot();
  const spec = shell.specFor({ enabled: true, excludeFromCapture: false, widgets: [
    W(), W({ id: 'lw_aaaa0002', widget: 'media' }),
    W({ id: 'lw_aaaa0003', widget: 'clock', surface: 'overlay', monitor: '\\\\.\\DISPLAY2' }),
    W({ id: 'lw_aaaa0004', widget: 'notes', surface: 'anchor', anchor: { app: 'EXCEL.EXE', corner: 'br' } }),
  ] });
  assert.equal(spec.exclude, false);
  assert.deepEqual(spec.surfaces.map((s) => [s.key, s.kind]), [
    ['desktop:', 'desktop'], ['overlay:\\\\.\\DISPLAY2', 'overlay'], ['anchor:lw_aaaa0004', 'anchor'],
  ]);
  assert.equal(spec.surfaces[2].anchor.app, 'EXCEL.EXE');
  assert.equal(spec.surfaces[1].monitor, '\\\\.\\DISPLAY2');
});

test('"widgets only": the driver page opens the alerts window first, unless the user turned it off', () => {
  const layers = { enabled: true, widgets: [W()] };
  const keys = (b) => { b.ctx.window.LayersShell.sync(); b.flush(); return b.sent().at(-1).surfaces.map((s) => [s.key, s.kind]); };
  assert.deepEqual(keys(boot({ driver: true, layers, settings: { usageMode: 'widgets' } })),
    [['alerts:', 'overlay'], ['desktop:', 'desktop']]);
  // No widgets placed: the alerts window still opens.
  assert.deepEqual(keys(boot({ driver: true, layers: { enabled: false, widgets: [] }, settings: { usageMode: 'widgets' } })),
    [['alerts:', 'overlay']]);
  assert.deepEqual(keys(boot({ driver: true, layers, settings: { usageMode: 'widgets', notifications: { onScreen: false } } })),
    [['desktop:', 'desktop']]);
  // The dashboard shows its own pop-ups, also when opened from the tray in "widgets only".
  assert.deepEqual(keys(boot({ layers, settings: { usageMode: 'both' } })), [['desktop:', 'desktop']]);
  assert.deepEqual(keys(boot({ search: '?shell=main&full=1', layers, settings: { usageMode: 'widgets' } })), [['desktop:', 'desktop']]);
});

test('the alerts window is never pushed out by a full set of widgets', () => {
  const widgets = Array.from({ length: 24 }, (_, i) => W({ id: 'lw_b' + String(i).padStart(7, '0'), surface: 'anchor', anchor: { app: 'a.exe' } }));
  const shellForMenu = boot().shell;
  assert.equal(shellForMenu.specFor({ enabled: true, widgets: [] }, { menu: true }).capturing, undefined);
  assert.equal(shellForMenu.specFor({ enabled: true, widgets: [] }, { menu: true, capturing: true }).capturing, true, 'the menu stays out of a recording');
  const overGame = shellForMenu.specFor({ enabled: true, widgets: [] }, { menu: true, top: true, front: 2 });
  assert.equal(overGame.top, true, 'a game keeps the menu on top of it');
  assert.equal(overGame.front, 2);
  const noMenu = shellForMenu.specFor({ enabled: true, widgets: [] }, { top: true, front: 2 });
  assert.equal(noMenu.top, undefined, 'with no menu open a game changes nothing in the spec');
  assert.equal(noMenu.front, undefined);
  const spec = boot().shell.specFor({ enabled: true, widgets }, { alerts: true });
  assert.equal(spec.surfaces[0].key, 'alerts:');
  assert.equal(spec.surfaces.length, 25);
});

test('switched off, there is nothing to open', () => {
  const { shell } = boot();
  assert.deepEqual(shell.specFor({ enabled: false, widgets: [W()] }).surfaces, []);
});

test('a browser, an older shell or a layer page never sends a shell signal', () => {
  const layers = { enabled: true, widgets: [W()] };
  for (const opts of [{ native: false }, { caps: {} }, { search: '?layer=desktop:' }]) {
    const b = boot({ ...opts, layers });
    b.shell.sync();
    b.flush();
    assert.equal(b.signals.length, 0, JSON.stringify(opts));
    assert.equal(b.posts.length, 0, 'no report either');
    assert.equal(b.intervals.length, 0, 'and no timer');
  }
});

test('a shell that cannot draw layers never reports that it can, even on a screen push', () => {
  const b = boot({ caps: { layers: false, layersWhy: 'wayland', displays: [{ id: 'screen', primary: true }] }, layers: { enabled: true, widgets: [W()] } });
  b.shell.onDisplays();
  b.ctx.window.__XENON_NATIVE_CAPS__.displays = [{ id: 'screen2', primary: true }];
  b.shell.onDisplays();
  b.flush();
  assert.equal(b.posts.length, 0);
  assert.equal(b.signals.length, 0);
});

test('nothing placed, nothing sent: a launch without layers costs no signal', () => {
  const b = boot({ layers: { enabled: false, widgets: [] } });
  b.shell.sync();
  b.flush();
  assert.equal(b.signals.length, 0);
});

test('a change is sent once, a repeat is not, and switching off closes the windows', () => {
  const b = boot({ layers: { enabled: true, widgets: [W()] } });
  b.shell.sync();
  b.shell.sync();
  b.flush();
  assert.equal(b.signals.length, 1, 'two calls in a row coalesce');
  assert.equal(b.sent()[0].surfaces[0].key, 'desktop:');
  b.shell.sync();
  b.flush();
  assert.equal(b.signals.length, 1, 'unchanged: no signal');
  b.ctx.hubSettings.layers = { enabled: false, widgets: [W()] };
  b.shell.sync();
  b.flush();
  assert.deepEqual(b.sent()[1].surfaces, [], 'an empty list closes every layer window');
});

test('a page still loading waits for it to end, even when its load event never comes', async () => {
  const b = boot({ layers: { enabled: true, widgets: [W()] }, readyState: 'interactive' });
  b.shell.sync();
  b.shell.sync();
  b.flush();
  assert.deepEqual(b.signals, [], 'a signal now would cancel the load');
  assert.equal(b.posts.length, 0);
  b.finishLoading();
  b.flush();
  b.flush();
  assert.equal(b.sent().length, 1, 'one sync, however many asked while loading');
  assert.equal(b.sent()[0].surfaces[0].key, 'desktop:');
  await Promise.resolve();
  assert.equal(b.posts.length, 1, 'the shell reports it can draw layers');
});

test('a monitor change re-sends the same layers, so the windows move with the screens', () => {
  const b = boot({ layers: { enabled: true, widgets: [W()] } });
  b.shell.sync();
  b.flush();
  b.shell.onDisplays();
  b.flush();
  assert.equal(b.signals.length, 2);
});

test('a display push with the same screens sends nothing: the shell pushes after every load', async () => {
  // Each signal is a navigation the shell cancels, and the shell used to push
  // the display state when one completed: answering every push looped ~3 times
  // a second.
  const caps = { layers: true, displays: [{ id: '\\\\.\\DISPLAY1', primary: true }], display: { active: '\\\\.\\DISPLAY1' } };
  const b = boot({ caps, layers: { enabled: true, widgets: [W()] } });
  await Promise.resolve();
  const reports = b.posts.length;
  b.shell.onDisplays();
  b.flush();
  assert.equal(b.signals.length, 1);
  for (let i = 0; i < 5; i++) { b.shell.onDisplays(); b.flush(); }
  assert.equal(b.signals.length, 1, 'same screens: no signal');
  assert.equal(b.posts.length, reports + 1, 'and no report');
  caps.displays = [...caps.displays, { id: '\\\\.\\DISPLAY2' }];
  b.shell.onDisplays();
  b.flush();
  assert.equal(b.signals.length, 2, 'a screen added: re-sent');
  caps.display = { active: '\\\\.\\DISPLAY2' };
  b.shell.onDisplays();
  b.flush();
  assert.equal(b.signals.length, 3, 'the dashboard moved: re-sent');
  assert.equal(b.posts.at(-1).body.dashboard, '\\\\.\\DISPLAY2', 'the server learns where the dashboard is now');
});

test('the report carries where each screen stands, for the map', async () => {
  const b = boot({ caps: { layers: true, displays: [{ id: 'D1', primary: true, name: 'A', width: 100, height: 50, x: -100, y: 20 }] }, layers: { enabled: true, widgets: [W()] } });
  await Promise.resolve();
  assert.equal(b.posts[0].body.monitors[0].x, -100);
  assert.equal(b.posts[0].body.monitors[0].y, 20);
});

test('the report carries the model and the size of each screen, for the menu to name it', async () => {
  const b = boot({ caps: { layers: true, displays: [{ id: 'D1', primary: true, name: 'DELL U2720Q', width: 2560, height: 1440 }] }, layers: { enabled: true, widgets: [W()] } });
  await Promise.resolve();
  assert.deepEqual(b.posts[0].body.monitors, [{ key: 'D1', primary: true, name: 'DELL U2720Q', width: 2560, height: 1440 }]);
});

test('the report names the screens the shell sees, and repeats with a self-healing sync', async () => {
  const b = boot({ layers: { enabled: true, widgets: [W()] } });
  await Promise.resolve();
  assert.equal(b.posts.length, 1);
  assert.equal(b.posts[0].url, 'http://127.0.0.1:3030/layers/host');
  assert.deepEqual(b.posts[0].body, { layers: true, scene: false, draw: false, menu: false, anchor: false, desks: false, pad: false, hide: false, monitors: [{ key: '\\\\.\\DISPLAY1', primary: true, name: '' }, { key: '\\\\.\\DISPLAY2', primary: false, name: '' }], dashboard: '' });
  b.shell.sync();
  b.flush();
  b.intervals[0]();
  b.flush();
  assert.equal(b.posts.length, 2);
  assert.equal(b.signals.length, 2, 'the periodic pass re-sends even when nothing changed');
});

test('a restarted server hears from the shell as soon as the stream is back, not at the next report', async () => {
  const b = boot({ layers: { enabled: true, widgets: [W()] } });
  await Promise.resolve();
  const reports = b.posts.length;
  b.shell.onStream();
  b.flush();
  assert.equal(b.posts.length, reports + 1, 'the menu key is armed again by this report');
});

test('the first connection of the stream adds nothing: the page has not started yet', async () => {
  const b = boot({ layers: { enabled: true, widgets: [W()] }, readyState: 'loading' });
  b.shell.onStream();
  await Promise.resolve();
  assert.equal(b.posts.length, 0);
});

test('the report says when the shell can follow an app, and only a real true counts', async () => {
  const yes = boot({ caps: { layers: true, anchor: true, displays: [{ id: 'D1', primary: true }] }, layers: { enabled: true, widgets: [W()] } });
  const odd = boot({ caps: { layers: true, anchor: 'yes', displays: [{ id: 'D1', primary: true }] }, layers: { enabled: true, widgets: [W()] } });
  await Promise.resolve();
  assert.equal(yes.posts[0].body.anchor, true);
  assert.equal(odd.posts[0].body.anchor, false);
});

test('the report says when the shell can keep widgets out of captures, and only a real true counts', async () => {
  const yes = boot({ caps: { layers: true, outOfCaptures: true, displays: [{ id: 'D1', primary: true }] }, layers: { enabled: true, widgets: [W()] } });
  const odd = boot({ caps: { layers: true, outOfCaptures: 1, displays: [{ id: 'D1', primary: true }] }, layers: { enabled: true, widgets: [W()] } });
  await Promise.resolve();
  assert.equal(yes.posts[0].body.hide, true);
  assert.equal(odd.posts[0].body.hide, false);
});

test('the shell offers widgets in captures only where it can keep them out: Windows and macOS, with layers', () => {
  const shell = read('../../apps/native/src-tauri/src/lib.rs');
  // Linux has no such flag.
  assert.ok(shell.includes('"outOfCaptures": layers_why.is_none() && cfg!(any(windows, target_os = "macos")),'));
});

test('macOS: the capture engine leaves the windows that ask not to be captured out by itself', () => {
  // ScreenCaptureKit on macOS 15 may show them, so a whole display names them in
  // its filter, keeps the list current while it runs, and a full-screen picture
  // goes through the same filter.
  const sck = read('../../apps/capture/src/mac/sck.rs');
  assert.ok(sck.includes('Target::Display(_) => no_share::windows()'));
  assert.ok(sck.includes('excludingWindows: &*left_out'));
  assert.ok(sck.includes('Target::Display(id) => no_share::Keeper::start(&stream, id, hide)'));
  const shot = read('../../apps/capture/src/mac/kit_shot.rs');
  assert.ok(shot.includes('sck::filter(&content, Target::Display(display), &no_share::windows())'));
  const mac = read('../../apps/capture/src/mac/mod.rs');
  assert.ok(mac.includes('let ran = if shot_by_kit(kit_display, cursor, &part)'));
});

test('wiring: the main page syncs at the end of every layout apply, after layer-host', () => {
  const d = read('../js/dashboard-layout/dashboard-layout.js');
  assert.match(d, /step\('layerHost', \(\) => window\.LayerHost\.place\(\)\);\n  else if \(window\.LayersShell\) step\('layersShell', \(\) => window\.LayersShell\.sync\(\)\);/);
  assert.match(read('../js/native-bridge.js'), /function onDisplaysChanged\(\) \{\n    \/\/ [^\n]*\n    if \(window\.LayersShell\) window\.LayersShell\.onDisplays\(\);/);
  const html = read('../index.html');
  assert.ok(html.indexOf('src="js/layers/layers-model.js"') < html.indexOf('src="js/layers-shell/layers-shell.js"'));
  assert.ok(html.indexOf('src="js/layers/layer-host.js"') < html.indexOf('src="js/layers-shell/layers-shell.js"'));
});

// The Ambient scene on the other screens (js/ambient/screen-scene-model.js).
const ScreenSceneModel = require('../js/ambient/screen-scene-model.js');
const SCENE_CAPS = { layers: true, scene: true, display: { active: 'D1' }, displays: [{ id: 'D1', primary: true }, { id: 'D2' }] };
function bootScene(opts) {
  const b = boot({ caps: SCENE_CAPS, ...opts });
  b.ctx.window.ScreenSceneModel = ScreenSceneModel;
  const keys = () => { b.flush(); const all = b.sent(); return all.length ? all.at(-1).surfaces.map((s) => [s.key, s.kind]) : null; };
  return { ...b, keys };
}

test('the wallpaper opens on the screen without the dashboard, after the widgets', () => {
  const b = bootScene({ layers: { enabled: true, widgets: [W()] }, settings: { ambientMode: { wallpaper: true } } });
  b.shell.sync();
  assert.deepEqual(b.keys(), [['desktop:', 'desktop'], ['wallpaper:D2', 'wallpaper']]);
});

test('the screensaver follows the idle time from the status, and a game closes both', () => {
  const b = bootScene({ settings: { ambientMode: { wallpaper: true, saverMinutes: 5 } } });
  b.shell.sync();
  assert.deepEqual(b.keys(), [['wallpaper:D2', 'wallpaper']]);
  b.shell.onStatus({ gaming: false, idleSec: 120 });
  assert.equal(b.sent().length, 1, 'idle time moving inside the same state sends nothing');
  b.shell.onStatus({ gaming: false, idleSec: 300 });
  assert.deepEqual(b.keys(), [['wallpaper:D2', 'wallpaper'], ['saver:D2', 'saver']]);
  b.shell.onStatus({ muted: true });
  assert.equal(b.sent().length, 2, 'a partial status changes nothing');
  b.shell.onStatus({ gaming: true, idleSec: 900 });
  assert.deepEqual(b.keys(), []);
});

test('a shell without the scene windows gets none', () => {
  const b = boot({ settings: { ambientMode: { wallpaper: true } } });
  b.ctx.window.ScreenSceneModel = ScreenSceneModel;
  b.shell.sync(); b.flush();
  assert.deepEqual(b.sent(), []);
});

test('the driver puts the scene on every screen', () => {
  const b = bootScene({ driver: true, settings: { usageMode: 'widgets', notifications: { onScreen: false }, ambientMode: { wallpaper: true } } });
  b.shell.sync();
  assert.deepEqual(b.keys(), [['wallpaper:D1', 'wallpaper'], ['wallpaper:D2', 'wallpaper']]);
});

test('wiring: the dashboard and the driver pass every status on, and load the model first', () => {
  assert.match(read('../js/main.js'), /window\.LayersShell\.onStatus\(data\)/);
  assert.match(read('../js/widget-sdk/shell-driver.js'), /window\.LayersShell\.onStatus\(d\)/);
  for (const page of ['../index.html', '../shell-driver.html']) {
    const html = read(page);
    assert.ok(html.indexOf('js/ambient/screen-scene-model.js') > 0 && html.indexOf('js/ambient/screen-scene-model.js') < html.indexOf('js/layers-shell/layers-shell.js'), page);
  }
  assert.match(engineSource(), /a\.enabled !== false && Number\(a\.saverMinutes\) > 0\) return true;/);
});

test('drawing on the screen opens the sheet first, only where the shell draws it, and closes it after', () => {
  const caps = { layers: true, draw: true, displays: [{ id: '\\\\.\\DISPLAY1', primary: true }] };
  const b = boot({ caps, layers: { enabled: false, widgets: [] } });
  b.shell.onDraw({ drawing: true });
  b.flush();
  assert.deepEqual(b.sent().at(-1).surfaces, [{ key: 'draw:', kind: 'draw', monitor: '' }]);
  b.shell.onDraw({ drawing: true });
  b.flush();
  assert.equal(b.signals.length, 1, 'the same state twice is one signal');
  b.shell.onDraw({ drawing: false });
  b.flush();
  assert.deepEqual(b.sent().at(-1).surfaces, []);
  // With widgets and the alerts window, the sheet still goes first.
  const w = boot({ caps, driver: true, layers: { enabled: true, widgets: [W()] }, settings: { usageMode: 'widgets' } });
  w.shell.onDraw({ drawing: true });
  w.flush();
  assert.deepEqual(w.sent().at(-1).surfaces.map((s) => s.key), ['draw:', 'alerts:', 'desktop:']);
  // Windows draws with the capture engine: its shell never says `draw`.
  const win = boot({ layers: { enabled: false, widgets: [] } });
  win.shell.onDraw({ drawing: true });
  win.flush();
  assert.equal(win.signals.length, 0);
});

test('the report tells the server whether the shell can open the drawing sheet', async () => {
  const yes = boot({ caps: { layers: true, draw: true, displays: [] } });
  const no = boot();
  for (const b of [yes, no]) { b.flush(); await new Promise((r) => setImmediate(r)); }
  assert.equal(yes.posts.find((p) => p.url.endsWith('/layers/host')).body.draw, true);
  assert.equal(no.posts.find((p) => p.url.endsWith('/layers/host')).body.draw, false);
});

test('desktops: the shell watches them only when a page is tied to one, even with nothing shown', () => {
  const pages = [{ id: 'lp_aaaa0001', name: 'Work' }, { id: 'lp_aaaa0002', name: 'Play', desktop: 2 }];
  const caps = { layers: true, desks: true, displays: [{ id: 'D1', primary: true }] };
  const tied = boot({ caps, layers: { enabled: true, widgets: [], pages, page: 'lp_aaaa0001' } });
  tied.shell.sync();
  tied.flush();
  assert.equal(tied.sent()[0].desks, true, 'no widget on the shown page, but the desktop still has to be watched');
  const untied = boot({ caps, layers: { enabled: true, widgets: [W()], pages: [pages[0]], page: 'lp_aaaa0001' } });
  untied.shell.sync();
  untied.flush();
  assert.equal(untied.sent()[0].desks, undefined);
  const noShell = boot({ caps: { ...caps, desks: false }, layers: { enabled: true, widgets: [W()], pages, page: 'lp_aaaa0001' } });
  noShell.shell.sync();
  noShell.flush();
  assert.equal(noShell.sent()[0].desks, undefined, 'a shell that cannot tell is never asked');
});

test('controller: the shell reads it only where it can and the menu can open, unless turned off', () => {
  const caps = { layers: true, menu: true, pad: true, displays: [{ id: 'D1', primary: true }] };
  const on = boot({ caps, layers: { enabled: false, widgets: [] } });
  on.shell.sync();
  on.flush();
  assert.equal(on.sent()[0].pad, true, 'no widget anywhere, but the chord still has to open the menu');
  const off = boot({ caps, layers: { enabled: true, widgets: [W()], menuPad: false } });
  off.shell.sync();
  off.flush();
  assert.equal(off.sent()[0].pad, undefined);
  const noMenu = boot({ caps: { ...caps, menu: false }, layers: { enabled: true, widgets: [W()] } });
  noMenu.shell.sync();
  noMenu.flush();
  assert.equal(noMenu.sent()[0].pad, undefined, 'no menu to open, nothing to read');
});

test('desktops: a change goes to the server once, bad values never, and the report repeats it', async () => {
  const b = boot({ caps: { layers: true, desks: true, displays: [{ id: 'D1', primary: true }] }, layers: { enabled: true, widgets: [W()] } });
  await Promise.resolve();
  assert.equal(b.posts[0].body.desks, true);
  await b.shell.onDesk({ current: 2, count: 3 });
  await b.shell.onDesk({ current: 2, count: 3 });
  await b.shell.onDesk({ current: -1, count: 3 });
  await b.shell.onDesk({ current: 'x', count: 3 });
  const desk = b.posts.filter((p) => p.url.endsWith('/layers/desk'));
  assert.deepEqual(desk.map((p) => p.body), [{ current: 2, count: 3 }]);
  b.intervals[0]();
  await Promise.resolve();
  assert.equal(b.posts.filter((p) => p.url.endsWith('/layers/desk')).length, 2, 'a restarted server hears it again');
});

test("Bit's vitals popup opens the alerts window with the dashboard up, only while it shows", async () => {
  const caps = { layers: true, displays: [{ id: '\\.\DISPLAY1', primary: true }] };
  const b = boot({ caps, layers: { enabled: false, widgets: [] } });
  b.shell.onVitalsPopup({ text: 'stand up', until: Date.now() - 1 });
  b.flush();
  assert.equal(b.signals.length, 0, 'a popup already over opens nothing');
  b.shell.onVitalsPopup({ text: 'stand up', until: Date.now() + 40 });
  b.flush();
  assert.deepEqual(b.sent().at(-1).surfaces, [{ key: 'alerts:', kind: 'overlay', monitor: '' }]);
  await new Promise((r) => setTimeout(r, 60));
  b.shell.sync();
  b.flush();
  assert.deepEqual(b.sent().at(-1).surfaces, [], 'the window closes once the popup is over');
  // A shell that cannot draw layers never opens it.
  const none = boot({ caps: { layers: false }, layers: { enabled: false, widgets: [] } });
  none.shell.onVitalsPopup({ text: 'x', until: Date.now() + 5000 });
  none.flush();
  assert.equal(none.signals.length, 0);
});

test('wiring: the dashboard and the driver pass the vitals popup on, and the alerts window shows it', () => {
  assert.match(read('../js/main.js'), /addEventListener\('vitals_nag'[\s\S]{0,160}LayersShell\.onVitalsPopup/);
  assert.match(read('../js/widget-sdk/shell-driver.js'), /addEventListener\('vitals_nag', onVitalsNag\)/);
  const alerts = read('../js/alerts/screen-alerts.js');
  assert.match(alerts, /ALWAYS = Object\.freeze\(\{ vitals_nag: vitalsPopup,/);
  assert.match(alerts, /if \(!always && !routine\(\)\) return;/);
  assert.match(read('../screen-alerts.html'), /js\/first-run\/usage-mode\.js[\s\S]*js\/alerts\/screen-alerts\.js/);
});
