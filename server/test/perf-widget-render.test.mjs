// js/perf-widget/perf-widget.js: the Game performance tile. Pinned here: idle says why in
// the words of THIS platform, live readings land in the right cells, the graph
// is a real path, game names are text (never markup), and a tile is built once
// and then only repainted, because it is meant to sit over a running game.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from './browser-source.mjs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { makeDom, settle } from './mini-dom.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(join(HERE, '..', 'js', 'perf-widget/perf-widget.js'), 'utf8');
const ACCESS = readFileSync(join(HERE, '..', 'js', 'system/sensor-access.js'), 'utf8');
const LABELS = {
  perf_idle: 'Start a game', perf_fps_off: 'FPS are off.', perf_fps_signin: 'Restart the PC', fps_turn_on: 'Turn on FPS', setup_on_pc: 'From the PC.', perf_fps_stopping: 'Reader stops', perf_fps_behind: 'Bring it front', perf_fps_quiet: 'No frames yet', perf_mac: 'Mac cannot', perf_linux: 'Use MangoHud', layout_widget_perf: 'Game performance',
  perf_last_more: 'Last game, {n} FPS more', perf_last_less: 'Last game, {n} FPS less',
  perf_last_same: 'Last game, same', perf_last: 'Last game', perf_duration: 'Duration',
  perf_dur_hm: '{h} h {m} min', perf_dur_m: '{m} min', perf_frametime: 'Frame time', perf_frame_short: 'Frame',
  perf_bench: 'Benchmark {t}', deck_act_benchmark: 'Benchmark', bench_running: 'Running', bench_saved: 'Saved',
  bench_saved_msg: '{avg} avg, low {low}', bench_show: 'Show', bench_too_short: 'Too short', bench_no_frames: 'No frames', bench_failed: 'Failed',
};

test('in a row the readings keep their size and grow from the corner the box leans on', () => {
  const CSS = readFileSync(join(HERE, '..', 'components', 'PerfWidget', 'PerfWidget.css'), 'utf8');
  assert.match(CSS, /\.perfw-wrap\.hud-row \{ flex-flow: row wrap/, 'too many readings go to a second line, never off the edge');
});

const LIVE = { active: true, process: 'Cyberpunk2077.exe', fps: 143.6, avgFps: 125, low1Fps: 88.2, low01Fps: null, frames: [7, 8, 30, 7] };

function mount({ seed = { active: false }, where = 'pager-page', layer = false, remote = false } = {}) {
  const dom = makeDom();
  const { document, mkEl } = dom;
  const page = mkEl('div');
  page.className = where;
  document.body.appendChild(page);
  const tile = mkEl('section');
  tile.setAttribute('data-dashboard-widget', 'perf');
  page.appendChild(tile);
  const host = mkEl('div');
  host.className = 'perf-widget-mount';
  tile.appendChild(host);
  const calls = [];
  const posts = [];
  const toasts = [];
  const timers = new Map();
  let timerId = 0;
  const opened = [];
  const sandbox = {
    document,
    __xenonRemote: remote,
    openSettingsCategory: (cat) => opened.push(cat),
    setTimeout: (fn, ms) => { timers.set(++timerId, { fn, ms }); return timerId; },
    clearTimeout: (id) => timers.delete(id),
    isLayerPage: () => layer,
    XenonToast: { show: (o) => toasts.push(o) },
    AlertToasts: createRequire(import.meta.url)('../js/alerts/alert-toasts.js'),
    PerfHud: createRequire(import.meta.url)('../js/performance/perf-hud.js'),
    makeEl: (tag, cls, text) => {
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text != null) n.textContent = text;
      return n;
    },
    apiJson: async (p, opts) => {
      if (opts && opts.method === 'POST') { posts.push({ p, body: JSON.parse(opts.body) }); return { ok: true }; }
      calls.push(p);
      return seed;
    },
    lang: 'en',
    toDisplayHwTemp: (c) => c * 9 / 5 + 32,
    hwTempUnitSuffix: () => 'F',
    t: (k) => LABELS[k] || k,
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(ACCESS, sandbox, { filename: 'sensor-access.js' });
  vm.runInContext(SRC, sandbox, { filename: 'perf-widget.js' });
  const q = (sel) => host.querySelector(sel);
  return { ...dom, sandbox, tile, host, calls, posts, toasts, timers, opened, q, seed: (v) => { seed = v; }, W: sandbox.PerfWidget };
}

test('without a game it dims and says why, in this platform\'s words', async () => {
  const m = mount();
  m.W.renderWidgets();
  await settle();
  assert.deepEqual(m.calls, ['/perf'], 'seeded once');
  assert.ok(m.q('.perfw-wrap').classList.contains('is-idle'));
  assert.equal(m.q('.perfw-fps b').textContent, '--');
  assert.equal(m.q('.perfw-state').textContent, 'Start a game');
  m.W.onSystem({ platform: 'darwin', cpu: 12 });
  assert.equal(m.q('.perfw-state').textContent, 'Mac cannot');
  m.W.onSystem({ platform: 'linux' });
  assert.equal(m.q('.perfw-state').textContent, 'Use MangoHud');
  m.W.renderWidgets();
  assert.equal(m.calls.length, 1, 'not seeded again while the tile stays');
});

test('a live reading fills the cells and draws the frame times', async () => {
  const m = mount({ seed: LIVE });
  m.W.renderWidgets();
  await settle();
  assert.ok(!m.q('.perfw-wrap').classList.contains('is-idle'));
  assert.equal(m.q('.perfw-game').textContent, 'Cyberpunk2077');
  assert.equal(m.q('.perfw-fps b').textContent, '144');
  assert.equal(m.q('.is-low1 .perfw-stat-val').textContent, '88');
  assert.equal(m.q('.is-low01').hidden, true, 'too few frames for a 0.1% low: hidden, not a fake number');
  assert.equal(m.q('.is-frame .perfw-stat-val').textContent, '8.0 ms');
  assert.equal(m.q('.is-low1').title, 'perf_low1_hint', 'what a low means, on hover and to screen readers');
  assert.equal(m.q('.is-frame').title, 'perf_frametime_hint');
  assert.match(m.q('path').getAttribute('d'), /^M0\.0 [\d.]+( L[\d.]+ [\d.]+){3}$/);
  m.W.onPerf({ active: false });
  assert.equal(m.q('path').getAttribute('d'), '');
  assert.equal(m.q('.perfw-game').textContent, '');
  assert.equal(m.q('.is-low01').hidden, false);
});

test('the hardware row uses the user\'s temperature unit and hides a missing reading', () => {
  const m = mount();
  m.W.renderWidgets();
  m.W.onSystem({ cpu: 41.4, gpu: 97.6, gpuTemp: 70 });
  assert.equal(m.q('.is-cpu .perfw-stat-val').textContent, '41%');
  assert.equal(m.q('.is-gpu .perfw-stat-val').textContent, '98%');
  assert.equal(m.q('.is-gpuTemp .perfw-stat-val').textContent, '158°F');
  m.W.onSystem({ cpu: null, gpu: null, gpuTemp: null });
  assert.equal(m.q('.is-cpu .perfw-stat-val').textContent, '--');
  assert.equal(m.q('.is-gpuTemp').hidden, true);
});

// Before a game the tile is the PC the game will run on, not three numbers in an empty box:
// processor and graphics card, each named, its load over a bar, then what else was chosen.
test('before a game the PC takes the tile: each part named, its load, and the readings chosen', () => {
  const m = mount();
  m.sandbox.shortHwName = (raw) => String(raw || '').replace(/^(AMD|NVIDIA GeForce) /, '');
  m.sandbox.hubSettings = { perfHud: { cpuTemp: true, cpuClock: true, cpuPower: true, ram: true, gpuClock: true, gpuPower: true, vram: true } };
  m.W.renderWidgets();
  const GB = 1024 ** 3;
  m.W.onSystem({
    cpu: 23.6, gpu: 8, cpuName: 'AMD Ryzen 7 7800X3D', gpuName: 'NVIDIA GeForce RTX 4080',
    cpuTemp: 50, gpuTemp: 41, cpuClockMHz: 4850, gpuClockMHz: null, power: { gpu: 31.2 },
    memory: { used: 12.4 * GB, total: 32 * GB }, vramUsed: 2.1 * GB, vramTotal: 16 * GB,
  });
  const col = (part) => m.q('.perfw-rig-' + part);
  const rows = (part) => [...col(part).querySelectorAll('.perfw-rig-row')].filter((r) => !r.hidden)
    .map((r) => r.querySelector('span').textContent + '=' + r.querySelector('b').textContent);
  assert.equal(col('cpu').querySelector('.perfw-rig-name').textContent, 'Ryzen 7 7800X3D');
  assert.equal(col('gpu').querySelector('.perfw-rig-name').textContent, 'RTX 4080');
  assert.equal(col('cpu').querySelector('.perfw-rig-load').textContent, '24%');
  assert.equal(col('gpu').querySelector('.perfw-rig-bar i').style.width, '8%');
  assert.deepEqual(rows('cpu'), ['perf_rig_temp=122°F', 'perf_rig_clock=4.85 GHz', 'perf_ram=12.4/32 GB'],
    'what this PC cannot read (CPU power here) is left out, never a dash');
  assert.deepEqual(rows('gpu'), ['perf_rig_temp=106°F', 'perf_rig_power=31 W', 'perf_vram=2.1/16 GB']);
  m.W.onSystem({ cpu: 31, gpu: null, cpuName: '', gpuName: '' });
  assert.equal(col('cpu').querySelector('.perfw-rig-name').textContent, 'perf_cpu', 'no name: the part says what it is');
  assert.equal(col('gpu').hidden, true, 'a graphics card the PC does not read is not drawn');
  assert.equal(col('cpu').querySelector('.perfw-rig-bar i').style.width, '31%');
});

// Blackwood135 on Discord: the degrees are what they look at, the load comes second.
test('the degrees can be the large number, with the load in their row', () => {
  const m = mount();
  m.sandbox.hubSettings = { perfHud: {}, hwTempFirst: true };
  m.W.renderWidgets();
  const sys = { cpu: 34, gpu: 88, cpuName: 'CPU', gpuName: 'GPU', cpuTemp: 50, gpuTemp: 70 };
  const col = (part) => m.q('.perfw-rig-' + part);
  const says = (part) => [col(part).querySelector('.perfw-rig-load').textContent, col(part).querySelector('.perfw-rig-bar i').style.width,
    ...[...col(part).querySelectorAll('.perfw-rig-row')].filter((r) => !r.hidden).map((r) => r.querySelector('span').textContent + '=' + r.querySelector('b').textContent)];
  m.W.onSystem(sys);
  assert.deepEqual(says('gpu'), ['158°F', '70%', 'guardian_g_load=88%']);
  assert.deepEqual(says('cpu'), ['122°F', '50%', 'guardian_g_load=34%'], 'both parts alike, though the processor has no degrees by default');
  m.W.onSystem({ ...sys, gpuTemp: null });
  assert.deepEqual(says('gpu'), ['88%', '88%'], 'no temperature read: the load stays large');
  m.sandbox.hubSettings = { perfHud: { gpu: false }, hwTempFirst: true };
  m.W.onSystem(sys);
  assert.deepEqual(says('gpu'), ['158°F', '70%'], 'a load turned off is not brought back');
  m.sandbox.hubSettings = { perfHud: {} };
  m.W.onSystem(sys);
  assert.deepEqual(says('gpu'), ['88%', '88%', 'perf_rig_temp=158°F'], 'turned off again, all is as before');
});

// #180: the readings chosen in Settings apply between games too. The same choices made
// nothing change while the PC filled the tile, which read as a setting that did not work.
test('before a game the PC shows only what was chosen, and follows a change at once', () => {
  const m = mount();
  m.sandbox.hubSettings = { perfHud: {} };
  m.W.renderWidgets();
  const sys = { cpu: 40, gpu: 70, cpuName: 'CPU', gpuName: 'GPU', cpuTemp: 60, gpuTemp: 65, cpuClockMHz: 5200, gpuClockMHz: 2800, power: { cpu: 90, gpu: 300 } };
  m.W.onSystem(sys);
  const col = (part) => m.q('.perfw-rig-' + part);
  const shown = (part) => [...col(part).querySelectorAll('.perfw-rig-row')].filter((r) => !r.hidden).length;
  assert.equal(shown('cpu'), 0, 'by default the processor shows its load alone');
  assert.equal(shown('gpu'), 1, 'and the graphics card its load and temperature');
  assert.ok(col('cpu').classList.contains('is-bare'), 'a part with no row chosen keeps its load across the column');
  m.sandbox.hubSettings = { perfHud: { gpuTemp: false, cpuTemp: true } };
  m.W.onSystem(sys);
  assert.equal(shown('gpu'), 0, 'the temperature turned off is gone');
  assert.equal(shown('cpu'), 1, 'the one turned on is there');
  m.sandbox.hubSettings = { perfHud: { gpu: false, gpuTemp: false } };
  m.W.onSystem(sys);
  assert.equal(col('gpu').hidden, true, 'a part with nothing chosen is not drawn');
  assert.equal(m.q('.perfw-wrap').classList.contains('is-norig'), false);
  m.sandbox.hubSettings = { perfHud: { cpu: false, gpu: false, gpuTemp: false } };
  m.W.onSystem(sys);
  assert.equal(m.q('.perfw-wrap').classList.contains('is-norig'), true, 'nothing of the PC chosen: the line alone');
});

test('a game name is text, never markup', () => {
  const m = mount();
  m.W.renderWidgets();
  m.W.onPerf({ ...LIVE, process: '<img src=x onerror=alert(1)>.exe' });
  const game = m.q('.perfw-game');
  assert.equal(game.textContent, '<img src=x onerror=alert(1)>');
  assert.equal(game.children.length, 0);
  assert.doesNotMatch(SRC, /innerHTML/);
});

test('built once, repainted after; rebuilt for a new language', () => {
  const m = mount();
  m.W.renderWidgets();
  const wrap = m.q('.perfw-wrap');
  for (let i = 0; i < 20; i++) m.W.onPerf({ ...LIVE, fps: 60 + i });
  assert.equal(m.q('.perfw-wrap'), wrap, 'four readings a second must not rebuild the tile');
  assert.equal(m.q('.perfw-fps b').textContent, '79');
  m.sandbox.lang = 'it';
  m.W.renderWidgets();
  assert.notEqual(m.q('.perfw-wrap'), wrap);
  assert.equal(m.q('.perfw-fps b').textContent, '79', 'the last reading survives the rebuild');
});

test('only tiles on a page or a layer slot are painted', () => {
  const m = mount({ where: 'palette-preview' });
  m.W.renderWidgets();
  m.W.onPerf(LIVE);
  assert.equal(m.host.children.length, 0);
  assert.deepEqual(m.calls, []);
});

test('the graph keeps a stutter as a spike and refuses junk', () => {
  const { graphPath } = mount().W;
  assert.equal(graphPath([]), '');
  assert.equal(graphPath([8]), '');
  assert.equal(graphPath(null), '');
  assert.equal(graphPath([8, NaN, -1, 8]), 'M0.0 22.6 L120.0 22.6');
  // The 50 ms frame touches the top band; the 8 ms frames sit low.
  const ys = graphPath([8, 50, 8]).split(/[ML]/).filter(Boolean).map((p) => Number(p.trim().split(' ')[1]));
  assert.ok(ys[1] < 5 && ys[0] > 30 && ys[2] > 30, ys.join(','));
});

test('between games it shows the last one and how it compares', async () => {
  const last = { game: 'cyberpunk2077', avgFps: 112.4, low1Fps: 71, low01Fps: null, durationS: 4320, deltaAvgFps: 12.3 };
  const m = mount({ seed: { active: false, last } });
  m.W.renderWidgets();
  await settle();
  const wrap = m.q('.perfw-wrap');
  assert.ok(wrap.classList.contains('is-last'));
  assert.ok(!wrap.classList.contains('is-idle'));
  assert.equal(m.q('.perfw-game').textContent, 'cyberpunk2077');
  assert.equal(m.q('.perfw-fps b').textContent, '112');
  assert.equal(m.q('.is-low1 .perfw-stat-val').textContent, '71');
  assert.equal(m.q('.is-low01').hidden, true, 'a low the PC could not measure is left out, not dashed');
  assert.equal(m.q('.is-frame .perfw-stat-label').textContent, 'Duration');
  assert.equal(m.q('.is-frame .perfw-stat-val').textContent, '1 h 12 min');
  assert.equal(m.q('.is-frame').title, '', 'a duration needs no frame time hint');
  assert.equal(m.q('.perfw-state').textContent, 'Last game, 12 FPS more');

  m.W.onPerf({ active: false, last: { ...last, deltaAvgFps: -0.4, durationS: 600 } });
  assert.equal(m.q('.perfw-state').textContent, 'Last game, same');
  assert.equal(m.q('.is-frame .perfw-stat-val').textContent, '10 min');
  m.W.onPerf({ active: false, last: { ...last, deltaAvgFps: -7.6 } });
  assert.equal(m.q('.perfw-state').textContent, 'Last game, 8 FPS less');
  m.W.onPerf({ active: false, last: { ...last, deltaAvgFps: null } });
  assert.equal(m.q('.perfw-state').textContent, 'Last game', 'a first session has nothing to compare');

  m.W.onPerf(LIVE);
  assert.ok(!wrap.classList.contains('is-last'), 'a running game wins over the last one');
  assert.equal(m.q('.is-frame .perfw-stat-label').textContent, 'Frame');
  m.W.onPerf({ active: false, last: { game: 'x', avgFps: 0 } });
  assert.ok(wrap.classList.contains('is-idle'), 'junk is no last game');
});

test('a running benchmark takes the head with its time, and leaves with it', () => {
  const m = mount();
  m.W.renderWidgets();
  m.W.onPerf({ ...LIVE, bench: { elapsedS: 65 } });
  assert.ok(m.q('.perfw-wrap').classList.contains('is-bench'));
  assert.equal(m.q('.perfw-game').textContent, 'Benchmark 1:05');
  m.W.onPerf({ ...LIVE, bench: { elapsedS: 3725 } });
  assert.equal(m.q('.perfw-game').textContent, 'Benchmark 62:05');
  m.W.onPerf({ ...LIVE, bench: null });
  assert.ok(!m.q('.perfw-wrap').classList.contains('is-bench'));
  assert.equal(m.q('.perfw-game').textContent, 'Cyberpunk2077');
  m.W.onPerf({ active: false, bench: { elapsedS: 5 } });
  assert.ok(!m.q('.perfw-wrap').classList.contains('is-bench'), 'no game, no benchmark line');
});

test('a benchmark says when it starts and what it saved, once, on the dashboard only', async () => {
  const m = mount();
  m.W.onBenchmark({ running: true, game: 'cyberpunk2077' });
  m.W.onBenchmark({ running: false, result: { ok: true, game: 'cyberpunk2077', avgFps: 112.4, low1Fps: 71.2, file: 'x.csv' } });
  m.W.onBenchmark({ running: false, result: { ok: false, error: 'too_short' } });
  m.W.onBenchmark({ running: false, result: { ok: false, error: 'no_frames' } });
  m.W.onBenchmark({ running: false, result: { ok: false, error: 'write_failed' } });
  m.W.onBenchmark(null);
  assert.deepEqual(m.toasts.map((o) => [o.type, o.kicker, o.title, o.message || '']), [
    ['info', 'cyberpunk2077', 'Running', ''],
    ['success', 'cyberpunk2077', 'Saved', '112 avg, low 71'],
    ['error', 'Benchmark', 'Too short', ''],
    ['error', 'Benchmark', 'No frames', ''],
    ['error', 'Benchmark', 'Failed', ''],
  ]);
  assert.equal(m.toasts[1].important, true, 'the answer to what the user started is never held back');
  m.toasts[1].actions[0].onClick();
  await settle();
  assert.deepEqual(m.posts, [{ p: '/actions/run', body: { type: 'benchmark', mode: 'reveal' } }]);

  const gone = mount();
  gone.W.onBenchmark({ running: false, result: { ok: true, game: 'g', avgFps: 60, low1Fps: 50, file: 'x.csv', folderMissing: true } });
  assert.match(gone.toasts[0].message, /^60 avg, low 50 · \S/, 'the chosen folder is gone: said after the numbers');

  const layer = mount({ layer: true });
  layer.W.onBenchmark({ running: true, game: 'g' });
  assert.equal(layer.toasts.length, 0, 'a layer window shows the tile, not a second toast');
});

test('while the game stutters one line says why; smooth, capped or no game says nothing', () => {
  const m = mount();
  m.W.renderWidgets();
  const wrap = () => m.q('.perfw-wrap');
  const line = () => m.q('.perfw-state').textContent;
  m.W.onPerf({ ...LIVE, why: { verdict: 'stutter', reason: 'vram_full' } });
  assert.ok(wrap().classList.contains('is-why'));
  assert.equal(line(), 'Video memory full');
  m.W.onPerf({ ...LIVE, why: { verdict: 'low', reason: 'gpu_bound' } });
  assert.equal(line(), 'Graphics card at full load');
  for (const why of [{ verdict: 'smooth', reason: 'capped' }, { verdict: 'stutter', reason: '<b>x</b>' }, null]) {
    m.W.onPerf({ ...LIVE, why });
    assert.ok(!wrap().classList.contains('is-why'));
    assert.equal(line(), '');
  }
  m.W.onPerf({ active: false, why: { verdict: 'stutter', reason: 'loading' } });
  assert.ok(!wrap().classList.contains('is-why'), 'no game, no line');
});

test('the answer to "why does it stutter?" is one toast, on the dashboard only', () => {
  const m = mount();
  m.W.onStutterWhy({ ok: true, process: 'Cyberpunk2077.exe', verdict: 'smooth', reason: 'capped', cap: 60, fps: 60 });
  m.W.onStutterWhy({ ok: true, process: 'game.exe', verdict: 'stutter', reason: 'loading' });
  m.W.onStutterWhy({ ok: false, error: 'no_frames' });
  m.W.onStutterWhy({ ok: true, reason: 'made_up' });
  m.W.onStutterWhy(null);
  assert.deepEqual(m.toasts.map((o) => [o.type, o.kicker, o.title]), [
    ['success', 'Cyberpunk2077', 'Capped at 60 FPS'],
    ['info', 'game', 'Loading stutter'],
  ]);
  const layer = mount({ layer: true });
  layer.W.onStutterWhy({ ok: true, process: 'g', verdict: 'smooth', reason: 'smooth', fps: 90 });
  assert.equal(layer.toasts.length, 0);
});

// Measured in headless Edge at 120-260 px tall and 200-420 px wide: these are
// the rules that keep the why line (and the stacked lows) inside the tile.
test('on short or narrow tiles the why line takes the graph\'s place, then leaves', () => {
  const css = readFileSync(join(HERE, '..', 'components', 'PerfWidget', 'PerfWidget.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const block = (query) => {
    const at = css.indexOf('@container ' + query + ' {');
    assert.ok(at >= 0, 'missing @container ' + query);
    return css.slice(at, css.indexOf('\n}', at));
  };
  assert.match(block('(max-height: 160px)'), /\.perfw-wrap\.is-why \.perfw-graph \{ display: none; \}/);
  assert.match(block('(max-width: 300px) and (max-height: 220px)'), /\.perfw-wrap\.is-why \.perfw-graph,\s*\.perfw-wrap\.is-why \.perfw-hw \{ display: none; \}/);
  const short = block('(max-width: 300px) and (max-height: 140px)');
  assert.match(short, /\.perfw-wrap\.is-why \.perfw-state \{ display: none; \}/);
  assert.match(short, /\.perfw-lows \{ display: none; \}/);
  assert.match(block('(max-height: 100px)'), /\.perfw-wrap\.is-why \.perfw-state \{ display: none; \}/);
  // Two lines, not an ellipsis: "Exclusive full screen: no widgets over it" lost its end in Italian at 300 px.
  const line = css.match(/\.perfw-wrap\.is-why \.perfw-state \{[^}]*\}/)[0];
  assert.match(line, /line-clamp: 2/);
  assert.doesNotMatch(line, /nowrap/);
  // "Производительность в игре" ran out of a 200 px tile: the title gives way too, after the game name.
  assert.match(css, /\.perfw-title \{ flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis;/);
});

test('a game that runs but cannot be read is named, never "start a game"', () => {
  const m = mount();
  m.W.renderWidgets();
  m.W.onPerf({ active: false, game: 'Tabletop Simulator.exe' });
  const wrap = m.q('.perfw-wrap');
  assert.ok(wrap.classList.contains('is-idle'));
  assert.equal(m.q('.perfw-game').textContent, 'Tabletop Simulator');
  assert.equal(m.q('.perfw-state').textContent, '', 'its first seconds: nothing is said yet');
  assert.equal(m.q('.perfw-fps b').textContent, '--');
  m.W.onSystem({ platform: 'win32' });
  m.W.onPerf({ active: false, game: 'Tabletop Simulator.exe', reader: false });
  assert.equal(m.q('.perfw-state').textContent, 'FPS are off.');
  // Each cause the server names comes with what to do.
  for (const [k, text] of [['stopping', 'Reader stops'], ['behind', 'Bring it front'], ['quiet', 'No frames yet']]) {
    m.W.onPerf({ active: false, game: 'Tabletop Simulator.exe', [k]: true });
    assert.equal(m.q('.perfw-state').textContent, text, k);
  }
  m.W.onPerf({ active: false, game: 'Tabletop Simulator.exe', behind: 'yes' });
  assert.equal(m.q('.perfw-state').textContent, '', 'only a real true counts');
  // The last game waits for this one to end: its numbers are not this game's.
  m.W.onPerf({ active: false, game: 'Tabletop Simulator.exe', last: { game: 'old', avgFps: 90 } });
  assert.ok(!wrap.classList.contains('is-last'));
  assert.equal(m.q('.perfw-game').textContent, 'Tabletop Simulator');
  // A Mac keeps its own sentence; junk in `game` is no game.
  m.W.onSystem({ platform: 'darwin' });
  assert.equal(m.q('.perfw-state').textContent, 'Mac cannot');
  m.W.onSystem({ platform: 'win32' });
  m.W.onPerf({ active: false, game: { x: 1 } });
  assert.equal(m.q('.perfw-state').textContent, 'Start a game');
  assert.equal(m.q('.perfw-game').textContent, '');
  m.W.onPerf({ active: false });
  assert.equal(m.q('.perfw-state').textContent, 'Start a game');
});

// On Windows a new PC reads no frame rate until one key in Settings, Performance: the tile
// says so before any game, so nobody finds out in the middle of one.
test('while the FPS are off the tile has the key that turns them on, and one line', () => {
  const m = mount();
  m.W.renderWidgets();
  m.W.onSystem({ platform: 'win32', cpu: 12 });
  const wrap = m.q('.perfw-wrap');
  const off = () => wrap.classList.contains('is-off');
  assert.equal(off(), false, 'not known yet: nothing to offer');
  for (const blocked of [{ reader: false }, { access: 'rights' }]) {
    m.W.onPerf({ active: false, ...blocked });
    assert.equal(off(), true, JSON.stringify(blocked));
    assert.equal(m.q('.perfw-state').textContent, 'FPS are off.');
  }
  const key = m.q('.perfw-key');
  assert.equal(key.textContent, 'Turn on FPS');
  key.click();
  assert.deepEqual(m.opened, ['performance'], 'the tile opens the page: it never runs the setup');
  // The last game steps aside: its numbers would hide that the next one shows none.
  m.W.onPerf({ active: false, reader: false, last: { game: 'old', avgFps: 90 } });
  assert.equal(wrap.classList.contains('is-last'), false);
  // Allowed from the next sign-in: only a restart does it, so no key.
  m.W.onPerf({ active: false, access: 'signin' });
  assert.equal(off(), false);
  assert.equal(m.q('.perfw-state').textContent, 'Restart the PC');
  // It reads: back to the plain line, and never a key under live numbers.
  m.W.onPerf({ active: false });
  assert.equal(off(), false);
  assert.equal(m.q('.perfw-state').textContent, 'Start a game');
  m.W.onPerf({ ...LIVE, reader: false });
  assert.equal(off(), false);
  // Elsewhere than Windows that key does nothing.
  m.W.onSystem({ platform: 'linux' });
  m.W.onPerf({ active: false, reader: false });
  assert.equal(off(), false);
});

test('a phone is told to do it from the PC; over a game there is no key', () => {
  const phone = mount({ remote: true });
  phone.W.renderWidgets();
  phone.W.onSystem({ platform: 'win32' });
  phone.W.onPerf({ active: false, reader: false });
  assert.equal(phone.q('.perfw-key'), null);
  assert.equal(phone.q('.perfw-state').textContent, 'FPS are off. From the PC.');
  const over = mount({ layer: true });
  over.document.documentElement.dataset = { layer: 'overlay' };
  over.W.renderWidgets();
  over.W.onSystem({ platform: 'win32' });
  over.W.onPerf({ active: false, reader: false });
  assert.equal(over.q('.perfw-key'), null);
});

test('exclusive full screen says why widgets cannot show over it, unless a stutter cause needs the line', () => {
  const m = mount();
  m.W.renderWidgets();
  m.W.onPerf({ ...LIVE, exclusive: true });
  assert.equal(m.q('.perfw-state').textContent, 'excl_line');
  assert.ok(m.q('.perfw-wrap').classList.contains('is-why'));
  m.W.onPerf({ ...LIVE, exclusive: true, why: { verdict: 'stutter', reason: 'vram_full' } });
  assert.notEqual(m.q('.perfw-state').textContent, 'excl_line');
  m.W.onPerf({ ...LIVE, exclusive: false });
  assert.equal(m.q('.perfw-state').textContent, '');
});

test('the exclusive full screen hint is one toast, on the dashboard only', () => {
  const m = mount();
  m.W.onExclusiveHint({ process: 'Game.exe' });
  assert.equal(m.toasts.length, 1);
  assert.equal(m.toasts[0].kicker, 'Game');
  const layer = mount({ layer: true });
  layer.W.onExclusiveHint({ process: 'Game.exe' });
  assert.equal(layer.toasts.length, 0);
  m.W.onExclusiveHint(null);
  assert.equal(m.toasts.length, 1);
});

test('over a game the FPS row waits empty, and a Mac drops it', async () => {
  const m = mount({ layer: true });
  m.W.renderWidgets();
  await settle();
  const wrap = () => m.q('.perfw-wrap').classList;
  assert.equal(wrap().contains('is-idle'), true);
  m.W.onSystem({ platform: 'darwin' });
  assert.equal(wrap().contains('is-nofps'), true, 'a Mac cannot read other apps\' frames');
  m.W.onSystem({ platform: 'linux' });
  assert.equal(wrap().contains('is-nofps'), false);
});

test('over a game no sentence ever shows, whatever the reading says', async () => {
  const m = mount({ layer: true });
  m.document.documentElement.dataset = { layer: 'overlay' };
  m.W.renderWidgets();
  await settle();
  const said = () => m.q('.perfw-state').textContent;
  const wrap = () => m.q('.perfw-wrap').classList;
  const silent = (what) => {
    assert.equal(said(), '', what);
    assert.equal(wrap().contains('is-why'), false, what);
    assert.equal(wrap().contains('is-said'), false, what);
  };
  silent('no game');
  m.W.onPerf({ ...LIVE, why: { verdict: 'stutter', reason: 'ram_full' } });
  silent('a stutter cause');
  m.W.onPerf({ ...LIVE, exclusive: true });
  silent('exclusive full screen');
  m.W.onPerf({ active: false, game: 'Cyberpunk2077.exe', reader: false });
  silent('no frame reader');
  m.W.onSystem({ platform: 'linux' });
  silent('Linux');
  m.W.onSystem({ platform: 'darwin' });
  silent('a Mac');
});

test('the readings sit on one line when the person asks for it', async () => {
  const m = mount({ layer: true });
  m.sandbox.hubSettings = { perfHud: { layout: 'row' } };
  m.W.renderWidgets();
  await settle();
  m.W.applySettings?.();
  m.W.onPerf(LIVE);
  assert.equal(m.q('.perfw-wrap').classList.contains('hud-row'), true);
});

test('a live reading nobody refreshes is asked again, so a lost stream never leaves old FPS on screen', async () => {
  const m = mount({ seed: LIVE });
  m.W.renderWidgets();
  await settle();
  assert.equal(m.q('.perfw-fps b').textContent, '144');
  assert.equal(m.timers.size, 1, 'one watch, not one per reading');
  m.W.onPerf(LIVE);
  assert.equal(m.timers.size, 1);
  m.seed({ active: false });
  [...m.timers.values()][0].fn();
  await settle();
  assert.equal(m.calls.length, 2);
  assert.ok(m.q('.perfw-wrap').classList.contains('is-idle'));
  assert.equal(m.q('.perfw-fps b').textContent, '--');
  assert.equal([...m.timers.values()].length, 0, 'nothing runs once idle');
});

test('words put against an edge sit a fixed distance from it, and never while editing', () => {
  const CSS = readFileSync(join(HERE, '..', 'components', 'PerfWidget', 'PerfWidget.css'), 'utf8');
  assert.ok(CSS.includes(':not([data-layer-editing]) .layer-slot[data-edge-h="right"]:has(> [data-dashboard-widget] .perfw-wrap) { left: calc(100% - var(--hud-edge)); --hud-tx: -100%; }'));
});

test('the box of the words is the words, placed by their share of the screen', () => {
  const CSS = readFileSync(join(HERE, '..', 'components', 'PerfWidget', 'PerfWidget.css'), 'utf8');
  const rule = /\.layer-slot:has\(> \[data-dashboard-widget\] \.perfw-wrap\) \{[^}]*\}/.exec(CSS)[0];
  assert.match(rule, /left: calc\(var\(--layer-px, 0\) \* 100%\)/);
  assert.match(rule, /width: max-content/);
  assert.match(rule, /translate: var\(--hud-tx\) var\(--hud-ty\)/);
});

// Before the first game the PC takes the tile, in two columns, with the line under it; on a
// shorter tile the details go first, then the names and bars; a tiny one keeps the line alone.
// Over a game (a widget layer) the chosen rows stay instead: a panel there would be a dashboard.
test('without a game the PC fills the tile, and steps down with it', () => {
  const CSS = readFileSync(join(HERE, '..', 'components', 'PerfWidget', 'PerfWidget.css'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(CSS, /\.perfw-wrap\.is-idle \.perfw-main,\n\.perfw-wrap\.is-idle \.perfw-graph,\n\.perfw-wrap\.is-idle \.perfw-hw \{ display: none; \}/);
  assert.match(CSS, /\.perfw-wrap\.is-idle \.perfw-rig \{ flex: 0 1 auto; margin-top: auto;[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(CSS, /\.perfw-wrap\.is-idle \.perfw-state \{[^}]*margin-bottom: auto;/, 'the line right under the PC, the two in the middle');
  assert.match(CSS, /@container \(min-aspect-ratio: 11 \/ 5\) and \(min-height: 150px\) and \(min-width: 560px\) \{[^@]*\.perfw-rig-rows \{ display: flex; grid-column: 2;/,
    'a wide flat tile keeps the details, beside the load; not a phone, where half the tile cut the labels to two letters');
  assert.match(CSS, /\.perfw-rig-load \{ font-size: clamp\(/, 'the load grows with the tile');
  assert.match(CSS, /@container \(max-aspect-ratio: 3 \/ 2\) and \(min-height: 380px\) and \(min-width: 340px\) \{\n\s*\.perfw-wrap\.is-idle \.perfw-rig \{ grid-template-columns: minmax\(0, 1fr\);/,
    'as tall as wide, one part stands over the other and the numbers fill the height');
  assert.match(CSS, /@container \(max-height: 240px\) \{ \.perfw-rig-rows \{ display: none; \} \}/);
  assert.match(CSS, /@container \(max-height: 150px\) \{ \.perfw-rig-name, \.perfw-rig-bar \{ display: none; \} \}/);
  assert.match(CSS, /@container \(max-height: 105px\) \{ \.perfw-wrap\.is-idle \.perfw-rig \{ display: none; \}/);
  assert.match(CSS, /html\[data-layer="overlay"\] \.perfw-wrap\.is-idle \.perfw-rig \{ display: none; \}/);
  assert.match(CSS, /html\[data-layer="overlay"\] \.perfw-wrap\.is-idle:not\(\.hud-no-hw\) \.perfw-hw \{ display: flex; \}/);
  assert.match(CSS, /prefers-reduced-motion: reduce\) \{ \.perfw-rig-bar i \{ transition: none; \}/);
  // With the FPS to turn on, the key is the last to go: first the PC, then the line.
  assert.match(CSS, /@container \(max-height: 230px\) \{ \.perfw-wrap\.is-off \.perfw-rig \{ display: none; \}/);
  assert.match(CSS, /@container \(max-height: 135px\) \{ \.perfw-wrap\.is-off \.perfw-state \{ display: none; \}/);
});

test('one chip for both (a Mac): the columns say CPU and GPU, not its name twice', () => {
  const m = mount();
  m.sandbox.shortHwName = (raw) => String(raw || '');
  m.W.renderWidgets();
  m.W.onSystem({ cpu: 12, gpu: 3, cpuName: 'Apple M6', gpuName: 'Apple M6' });
  assert.equal(m.q('.perfw-rig-cpu .perfw-rig-name').textContent, 'perf_cpu');
  assert.equal(m.q('.perfw-rig-gpu .perfw-rig-name').textContent, 'perf_gpu');
});
